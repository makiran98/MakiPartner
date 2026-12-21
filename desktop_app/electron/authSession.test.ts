import { describe, expect, it, vi } from 'vitest'
import { createRequire } from 'node:module'
import { EventEmitter } from 'node:events'

const require = createRequire(import.meta.url)
const { createSessionRegistry, bindSessionLifecycle, registerMainFrameHandler, registerAuthenticatedMainFrameHandler, registerRoleMainFrameHandler } = require('./authSession.cjs')

describe('authSession', () => {
  it('vincula identidad autenticada al WebContents y no acepta identidad del renderer', () => {
    const sessions = createSessionRegistry()
    const session = sessions.establish(12, { id: 'user-1', role: 'jefe', nombre: 'Jefa', email: 'jefa@example.test', password: 'secret' })
    expect(session).toEqual({ userId: 'user-1', role: 'jefe', name: 'Jefa', email: 'jefa@example.test' })
    expect(sessions.get(12)).toBe(session)
    expect(sessions.get(13)).toBeNull()
    expect(Object.isFrozen(session)).toBe(true)
  })

  it('aplica roles permitidos y revoca sesiones', () => {
    const sessions = createSessionRegistry()
    sessions.establish(2, { id: 'employee-2', role: 'empleado_full' })
    expect(sessions.requireRole(2, ['jefe'])).toBeNull()
    expect(sessions.requireRole(2, ['empleado_full'])?.userId).toBe('employee-2')
    expect(sessions.revoke(2)).toBe(true)
    expect(sessions.get(2)).toBeNull()
    expect(sessions.revoke(2)).toBe(false)
  })

  it('requireSession devuelve únicamente una sesión vigente del WebContents', () => {
    let clock = 100
    const sessions = createSessionRegistry({ ttlMs: 50, now: () => clock })
    expect(sessions.requireSession(31)).toBeNull()
    sessions.establish(31, { id: 'user-31', role: 'empleado_full' })
    expect(sessions.requireSession(31)?.userId).toBe('user-31')
    expect(sessions.requireSession(32)).toBeNull()
    clock = 150
    expect(sessions.requireSession(31)).toBeNull()
  })

  it('rechaza identidades incompletas y emisores inválidos', () => {
    const sessions = createSessionRegistry()
    expect(() => sessions.establish(0, { id: 'u', role: 'jefe' })).toThrow()
    expect(() => sessions.establish(1, { id: 'u' })).toThrow()
    expect(() => sessions.establish(1, null)).toThrow()
  })
  it('expira sesiones abandonadas y bloquea también la comprobación de rol', () => {
    let clock = 1_000
    const sessions = createSessionRegistry({ ttlMs: 500, now: () => clock })
    sessions.establish(7, { id: 'employee-7', role: 'empleado_full' })
    expect(sessions.get(7)?.userId).toBe('employee-7')
    clock = 1_500
    expect(sessions.get(7)).toBeNull()
    expect(sessions.requireRole(7, ['empleado_full'])).toBeNull()
    expect(sessions.revoke(7)).toBe(false)
  })

  it('renueva el plazo solo cuando se establece una nueva autenticación', () => {
    let clock = 10
    const sessions = createSessionRegistry({ ttlMs: 100, now: () => clock })
    sessions.establish(8, { id: 'user-8', role: 'jefe' })
    clock = 90
    expect(sessions.get(8)?.userId).toBe('user-8')
    clock = 110
    expect(sessions.get(8)).toBeNull()
  })

  it('no consume la revocación al navegar un subframe y revoca al navegar el frame principal', () => {
    const sessions = createSessionRegistry()
    const webContents = new EventEmitter()
    sessions.establish(21, { id: 'user-21', role: 'jefe' })
    bindSessionLifecycle(webContents, sessions, 21)

    webContents.emit('did-start-navigation', {}, 'https://subframe.invalid', false, false)
    expect(sessions.get(21)?.userId).toBe('user-21')

    webContents.emit('did-start-navigation', {}, 'https://app.invalid', false, true)
    expect(sessions.get(21)).toBeNull()
  })

  it('revoca la sesión al destruir WebContents', () => {
    const sessions = createSessionRegistry()
    const webContents = new EventEmitter()
    sessions.establish(22, { id: 'user-22', role: 'empleado_full' })
    bindSessionLifecycle(webContents, sessions, 22)

    webContents.emit('destroyed')
    expect(sessions.get(22)).toBeNull()
  })
  it('no duplica listeners al volver a autenticar en el mismo WebContents', () => {
    const sessions = createSessionRegistry()
    const webContents = new EventEmitter()
    sessions.establish(23, { id: 'user-23a', role: 'jefe' })
    bindSessionLifecycle(webContents, sessions, 23)
    sessions.establish(23, { id: 'user-23b', role: 'jefe' })
    bindSessionLifecycle(webContents, sessions, 23)

    expect(webContents.listenerCount('did-start-navigation')).toBe(1)
    expect(webContents.listenerCount('destroyed')).toBe(1)
    expect(sessions.get(23)?.userId).toBe('user-23b')
    webContents.emit('did-start-navigation', {}, 'https://app.invalid', false, true)
    expect(sessions.get(23)).toBeNull()
    expect(webContents.listenerCount('did-start-navigation')).toBe(0)
    expect(webContents.listenerCount('destroyed')).toBe(0)
  })

  it('rechaza IPC desde iframes y permite el frame principal', () => {
    const handlers = new Map()
    const ipcMain = { handle: (channel, handler) => handlers.set(channel, handler) }
    const handler = vi.fn((_event, value) => value)
    registerMainFrameHandler(ipcMain, 'test:secure', handler)
    const invoke = handlers.get('test:secure')
    const mainFrame = {}
    const sender = { mainFrame }

    expect(invoke({ sender, senderFrame: mainFrame }, 'ok')).toBe('ok')
    expect(handler).toHaveBeenCalledTimes(1)
    expect(() => invoke({ sender, senderFrame: {} }, 'denied')).toThrow('UNTRUSTED_FRAME')
    expect(() => invoke({ sender, senderFrame: null }, 'denied')).toThrow('UNTRUSTED_FRAME')
    expect(handler).toHaveBeenCalledTimes(1)
  })
  it('no incorpora empresaId ni empleadoId aportados fuera de la identidad local autenticada', () => {
    const sessions = createSessionRegistry()
    const session = sessions.establish(41, {
      id: 'local-user-41',
      role: 'empleado_full',
      nombre: 'Empleado',
      empresaId: 'empresa-no-verificada',
      empleadoId: 'empleado-no-verificado'
    })

    expect(session).toEqual({
      userId: 'local-user-41',
      role: 'empleado_full',
      name: 'Empleado',
      email: ''
    })
    expect(session).not.toHaveProperty('empresaId')
    expect(session).not.toHaveProperty('empleadoId')
  })


  it('requires an authenticated session for main-frame IPC endpoints', () => {
    const handlers = new Map()
    const ipcMain = { handle: (channel, handler) => handlers.set(channel, handler) }
    const sessions = createSessionRegistry()
    const handler = vi.fn((_event, session, value) => ({ userId: session.userId, value }))
    registerAuthenticatedMainFrameHandler(ipcMain, sessions, 'test:authenticated', handler)
    const invoke = handlers.get('test:authenticated')
    const mainFrame = {}
    const event = { sender: { id: 51, mainFrame }, senderFrame: mainFrame }

    expect(() => invoke(event, 'secret')).toThrow('LOCAL_SESSION_REQUIRED')
    expect(handler).not.toHaveBeenCalled()
    sessions.establish(51, { id: 'user-51', role: 'empleado_full' })
    expect(invoke(event, 'ok')).toEqual({ userId: 'user-51', value: 'ok' })
    expect(() => invoke({ ...event, senderFrame: {} }, 'blocked')).toThrow('UNTRUSTED_FRAME')
  })

  it('requires the allowed role for privileged main-frame IPC endpoints', () => {
    const handlers = new Map()
    const ipcMain = { handle: (channel, handler) => handlers.set(channel, handler) }
    const sessions = createSessionRegistry()
    const handler = vi.fn((_event, session) => session.role)
    registerRoleMainFrameHandler(ipcMain, sessions, 'test:admin', ['jefe'], handler)
    const invoke = handlers.get('test:admin')
    const mainFrame = {}
    const event = { sender: { id: 52, mainFrame }, senderFrame: mainFrame }

    sessions.establish(52, { id: 'employee-52', role: 'empleado_full' })
    expect(() => invoke(event)).toThrow('LOCAL_SESSION_REQUIRED')
    expect(handler).not.toHaveBeenCalled()
    sessions.establish(52, { id: 'boss-52', role: 'jefe' })
    expect(invoke(event)).toBe('jefe')
    expect(handler).toHaveBeenCalledTimes(1)
  })

})