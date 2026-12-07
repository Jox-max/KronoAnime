import { Component } from 'react';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'Ocurrió un error inesperado.',
    };
  }

  componentDidCatch(error) {
    console.error('KronoAnime ErrorBoundary:', error);
  }

  handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
    this.props.onReset?.();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[50vh] bg-[#0A0A0A] text-zinc-100 flex items-center justify-center p-6">
          <div className="w-full max-w-sm bg-[#161616] border border-white/10 rounded-3xl p-6 text-center space-y-4 shadow-2xl">
            <img
              src="./logo.svg"
              alt="KronoAnime"
              className="w-12 h-12 rounded-2xl mx-auto border border-rose-500/30 object-cover"
            />
            <div className="space-y-1">
              <h2 className="text-base font-bold text-white">Algo falló en esta vista</h2>
              <p className="text-xs text-zinc-400 break-words">
                {this.state.errorMessage}
              </p>
            </div>
            <button
              type="button"
              onClick={this.handleReset}
              className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white transition"
            >
              Volver a intentar
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
