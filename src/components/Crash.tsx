import { Component, type ReactNode } from 'react';

/**
 * Filet de sécurité : une erreur d'affichage ne laisse jamais une page blanche. L'écran fautif est remplacé par un
 * message, la barre d'onglets reste utilisable, et le changement de page (`pageKey`) remet l'écran en marche.
 */
export class Crash extends Component<{ pageKey: string; children: ReactNode }, { failed?: string }> {
  state: { failed?: string } = {};

  static getDerivedStateFromError() {
    return { failed: '' };
  }

  componentDidCatch(error: unknown) {
    console.error('Écran en erreur :', error);
    // Fichier de la version précédente, disparu depuis une mise à jour : l'application est rechargée, une seule fois par minute
    if (/dynamically imported module|importing a module|Failed to fetch|module script/i.test(String(error)) && navigator.onLine !== false) {
      try {
        if (Date.now() - Number(sessionStorage.getItem('esn-reload') ?? 0) > 60000) {
          sessionStorage.setItem('esn-reload', String(Date.now()));
          window.location.reload();
          return;
        }
      } catch {
        /* stockage refusé : message avec le bouton « Recharger » */
      }
    }
    this.setState({ failed: this.props.pageKey });
  }

  componentDidUpdate() {
    if (this.state.failed && this.state.failed !== this.props.pageKey) this.setState({ failed: undefined });
  }

  render() {
    if (this.state.failed === undefined) return this.props.children;
    return (
      <div className="page">
        <div className="card" role="alert" style={{ marginTop: 24, textAlign: 'center' }}>
          <h1 style={{ fontSize: 22 }}>Cet écran n’a pas pu s’afficher</h1>
          <p className="muted">Vos données sont intactes. Rechargez l’application, ou revenez à l’accueil.</p>
          <div className="btn-row" style={{ marginTop: 14 }}>
            <button className="btn" onClick={() => window.location.reload()}>
              Recharger
            </button>
            <button className="btn secondary" onClick={() => (window.location.hash = '#/')}>
              Accueil
            </button>
          </div>
        </div>
      </div>
    );
  }
}
