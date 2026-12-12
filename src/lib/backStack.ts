const manejadores: Array<() => void> = [];

export function registrarAtras(manejador: () => void): () => void {
  manejadores.push(manejador);
  return () => {
    const indice = manejadores.lastIndexOf(manejador);
    if (indice >= 0) {
      manejadores.splice(indice, 1);
    }
  };
}

export function consumirAtras(): boolean {
  const ultimo = manejadores[manejadores.length - 1];
  if (!ultimo) {
    return false;
  }
  ultimo();
  return true;
}
