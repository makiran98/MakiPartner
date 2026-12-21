import { Component, type ReactNode, type ErrorInfo } from 'react'
import { AlertTriangle, RefreshCw } from 'lucide-react'

interface Props {
  children: ReactNode
  fallbackTitle?: string
}

interface State {
  hasError: boolean
  error: Error | null
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  }

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error }
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('[ErrorBoundary] Error capturado en componente:', error, errorInfo)
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: null })
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div style={{
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
          padding: 40, background: 'rgba(26,29,45,0.8)', border: '1px solid rgba(255,0,60,0.2)',
          borderRadius: 16, textAlign: 'center', margin: 20, backdropFilter: 'blur(10px)'
        }}>
          <div style={{
            width: 56, height: 56, borderRadius: '50%', background: 'rgba(255,0,60,0.1)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 16
          }}>
            <AlertTriangle size={28} style={{ color: '#ff003c' }} />
          </div>
          <h3 style={{ color: '#fff', fontSize: 18, fontWeight: 800, margin: '0 0 8px' }}>
            {this.props.fallbackTitle || 'Hubo un problema al cargar este módulo'}
          </h3>
          <p style={{ color: '#9ca3af', fontSize: 13, maxWidth: 500, lineHeight: 1.5, margin: '0 0 20px' }}>
            {this.state.error?.message || 'Error inesperado de renderizado.'}
          </p>
          <button
            onClick={this.handleReset}
            style={{
              display: 'flex', alignItems: 'center', gap: 8, padding: '10px 20px',
              background: 'linear-gradient(90deg, #00aaff, #0055ff)', border: 'none',
              borderRadius: 8, color: '#000', fontWeight: 800, fontSize: 13, cursor: 'pointer'
            }}
          >
            <RefreshCw size={14} /> Reintentar Carga
          </button>
        </div>
      )
    }

    return this.props.children
  }
}
