/**
 * MakiPartner - Servidor de Señalización P2P
 * Puerto: 4001
 * 
 * Este servidor SOLO facilita el "apretón de manos" inicial entre el Jefe y los Empleados.
 * Los archivos NUNCA pasan por aquí. Una vez conectados, todo fluye directo entre las PCs.
 * 
 * Ejecutar con: node signaling-server.cjs
 */

const { WebSocketServer } = require('ws')
const wss = new WebSocketServer({ port: 4001 })

// Mapa de clientes: role -> ws
const clients = new Map()

console.log('🚀 Servidor de Señalización MakiPartner activo en ws://localhost:4001')
console.log('   ↳ Los archivos viajan directo entre PCs (P2P real, sin intermediarios).\n')

wss.on('connection', (ws) => {
  let myRole = null

  ws.on('message', (data) => {
    let msg
    try { msg = JSON.parse(data) } catch { return }

    // Registro de rol (jefe o empleado)
    if (msg.type === 'register') {
      myRole = msg.role
      clients.set(myRole, ws)
      console.log(`[+] ${myRole} conectado. Clientes activos: ${[...clients.keys()].join(', ')}`)
      
      // Notificar al otro lado que alguien llegó
      const otherRole = myRole === 'jefe' ? 'empleado' : 'jefe'
      const other = clients.get(otherRole)
      if (other && other.readyState === 1) {
        other.send(JSON.stringify({ type: 'peer-connected', role: myRole }))
      }
      ws.send(JSON.stringify({ type: 'registered', role: myRole }))
      return
    }

    // Retransmitir señales WebRTC (offer, answer, ice-candidate) al otro lado
    if (['offer', 'answer', 'ice-candidate'].includes(msg.type)) {
      const targetRole = myRole === 'jefe' ? 'empleado' : 'jefe'
      const target = clients.get(targetRole)
      if (target && target.readyState === 1) {
        target.send(JSON.stringify(msg))
      }
    }
  })

  ws.on('close', () => {
    if (myRole) {
      clients.delete(myRole)
      console.log(`[-] ${myRole} desconectado.`)
      // Avisar al otro
      const otherRole = myRole === 'jefe' ? 'empleado' : 'jefe'
      const other = clients.get(otherRole)
      if (other && other.readyState === 1) {
        other.send(JSON.stringify({ type: 'peer-disconnected', role: myRole }))
      }
    }
  })
})
