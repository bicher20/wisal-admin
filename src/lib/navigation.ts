/** Change de page en la chargeant à neuf : rien de la page quittée ne reste en mémoire (compte précédent, réponses en route). */
export const hardRedirect = (url: string) => window.location.replace(url);
