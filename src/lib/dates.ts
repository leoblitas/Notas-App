const formatoHora = new Intl.DateTimeFormat('es', { hour: '2-digit', minute: '2-digit' });
const formatoDiaMes = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short' });
const formatoDiaMesAnio = new Intl.DateTimeFormat('es', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const MS_POR_DIA = 24 * 60 * 60 * 1000;

export function formatNoteDate(timestamp: number, ahora: number = Date.now()): string {
  const fecha = new Date(timestamp);
  const hoy = new Date(ahora);
  const inicioHoy = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()).getTime();

  if (timestamp >= inicioHoy) {
    return formatoHora.format(fecha);
  }
  if (timestamp >= inicioHoy - MS_POR_DIA) {
    return 'Ayer';
  }
  if (fecha.getFullYear() === hoy.getFullYear()) {
    return formatoDiaMes.format(fecha);
  }
  return formatoDiaMesAnio.format(fecha);
}
