import type { CellBorderMode, CellRef, TableBlockContent, TableCell } from '../types/note';
import { ANCHO_COLUMNA_PREDETERMINADO, crearCelda } from './blocks';

export interface Rango {
  r1: number;
  c1: number;
  r2: number;
  c2: number;
}

export interface BloqueCelda {
  fila: number;
  col: number;
  alto: number;
  ancho: number;
}

export function etiquetaColumna(indice: number): string {
  let numero = indice + 1;
  let etiqueta = '';
  while (numero > 0) {
    const resto = (numero - 1) % 26;
    etiqueta = String.fromCharCode(65 + resto) + etiqueta;
    numero = Math.floor((numero - 1) / 26);
  }
  return etiqueta;
}

export function etiquetaRango(rango: Rango): string {
  const inicio = `${etiquetaColumna(rango.c1)}${rango.r1 + 1}`;
  const fin = `${etiquetaColumna(rango.c2)}${rango.r2 + 1}`;
  return inicio === fin ? inicio : `${inicio}:${fin}`;
}

function clonarCelda(celda: TableCell): TableCell {
  return {
    ...celda,
    borders: { ...celda.borders },
    hiddenBy: celda.hiddenBy ? { ...celda.hiddenBy } : null,
  };
}

export function clonarCeldas(celdas: TableCell[][]): TableCell[][] {
  return celdas.map((fila) => fila.map(clonarCelda));
}

export function anclaDe(celdas: TableCell[][], fila: number, col: number): CellRef {
  const celda = celdas[fila]?.[col];
  if (!celda || !celda.hidden) {
    return { row: fila, col };
  }
  if (celda.hiddenBy) {
    return celda.hiddenBy;
  }
  for (let r = fila; r >= 0; r -= 1) {
    for (let c = col; c >= 0; c -= 1) {
      const candidata = celdas[r]?.[c];
      if (candidata && !candidata.hidden && r + candidata.rowSpan > fila && c + candidata.colSpan > col) {
        return { row: r, col: c };
      }
    }
  }
  return { row: fila, col };
}

export function bloqueDe(celdas: TableCell[][], fila: number, col: number): BloqueCelda {
  const ancla = anclaDe(celdas, fila, col);
  const celda = celdas[ancla.row]?.[ancla.col];
  return {
    fila: ancla.row,
    col: ancla.col,
    alto: celda ? Math.max(1, celda.rowSpan) : 1,
    ancho: celda ? Math.max(1, celda.colSpan) : 1,
  };
}

export function rangoDeBloque(bloque: BloqueCelda): Rango {
  return {
    r1: bloque.fila,
    c1: bloque.col,
    r2: bloque.fila + bloque.alto - 1,
    c2: bloque.col + bloque.ancho - 1,
  };
}

export function expandirRango(celdas: TableCell[][], rango: Rango): Rango {
  const filas = celdas.length;
  const columnas = celdas[0]?.length ?? 0;
  const resultado: Rango = {
    r1: Math.max(0, Math.min(rango.r1, rango.r2)),
    c1: Math.max(0, Math.min(rango.c1, rango.c2)),
    r2: Math.min(filas - 1, Math.max(rango.r1, rango.r2)),
    c2: Math.min(columnas - 1, Math.max(rango.c1, rango.c2)),
  };

  let cambio = true;
  while (cambio) {
    cambio = false;
    for (let fila = resultado.r1; fila <= resultado.r2; fila += 1) {
      for (let col = resultado.c1; col <= resultado.c2; col += 1) {
        const bloque = rangoDeBloque(bloqueDe(celdas, fila, col));
        if (bloque.r1 < resultado.r1) {
          resultado.r1 = bloque.r1;
          cambio = true;
        }
        if (bloque.c1 < resultado.c1) {
          resultado.c1 = bloque.c1;
          cambio = true;
        }
        if (Math.min(bloque.r2, filas - 1) > resultado.r2) {
          resultado.r2 = Math.min(bloque.r2, filas - 1);
          cambio = true;
        }
        if (Math.min(bloque.c2, columnas - 1) > resultado.c2) {
          resultado.c2 = Math.min(bloque.c2, columnas - 1);
          cambio = true;
        }
      }
    }
  }
  return resultado;
}

export function contarCeldasVisibles(celdas: TableCell[][], rango: Rango): number {
  let total = 0;
  for (let fila = rango.r1; fila <= rango.r2; fila += 1) {
    for (let col = rango.c1; col <= rango.c2; col += 1) {
      if (!celdas[fila][col].hidden) {
        total += 1;
      }
    }
  }
  return total;
}

function liberarBloque(celdas: TableCell[][], ancla: CellRef): void {
  const principal = celdas[ancla.row]?.[ancla.col];
  if (!principal) {
    return;
  }
  const alto = principal.rowSpan;
  const ancho = principal.colSpan;
  for (let i = 0; i < alto; i += 1) {
    for (let j = 0; j < ancho; j += 1) {
      const destino = celdas[ancla.row + i]?.[ancla.col + j];
      if (destino) {
        destino.hidden = false;
        destino.hiddenBy = null;
        destino.rowSpan = 1;
        destino.colSpan = 1;
      }
    }
  }
}

export function combinarRango(celdas: TableCell[][], rango: Rango): TableCell[][] {
  const area = expandirRango(celdas, rango);
  const copia = clonarCeldas(celdas);

  for (let fila = area.r1; fila <= area.r2; fila += 1) {
    for (let col = area.c1; col <= area.c2; col += 1) {
      const celda = copia[fila][col];
      if (!celda.hidden && (celda.rowSpan > 1 || celda.colSpan > 1)) {
        liberarBloque(copia, { row: fila, col });
      }
    }
  }

  const ancla = copia[area.r1][area.c1];
  ancla.rowSpan = area.r2 - area.r1 + 1;
  ancla.colSpan = area.c2 - area.c1 + 1;
  for (let fila = area.r1; fila <= area.r2; fila += 1) {
    for (let col = area.c1; col <= area.c2; col += 1) {
      if (fila === area.r1 && col === area.c1) {
        continue;
      }
      const celda = copia[fila][col];
      celda.hidden = true;
      celda.hiddenBy = { row: area.r1, col: area.c1 };
      celda.rowSpan = 1;
      celda.colSpan = 1;
    }
  }
  return copia;
}

export function descombinarCelda(celdas: TableCell[][], fila: number, col: number): TableCell[][] {
  const copia = clonarCeldas(celdas);
  liberarBloque(copia, anclaDe(copia, fila, col));
  return copia;
}

export function agregarFilaDespues(tabla: TableBlockContent, fila: number): TableBlockContent {
  const destino = fila + 1;
  const celdas = clonarCeldas(tabla.cells);
  const columnas = celdas[0]?.length ?? tabla.cols;
  const nueva: TableCell[] = [];
  const extendidas = new Map<string, CellRef>();

  for (let col = 0; col < columnas; col += 1) {
    const ancla = anclaDe(celdas, fila, col);
    const principal = celdas[ancla.row][ancla.col];
    if (ancla.row + principal.rowSpan - 1 > fila) {
      nueva.push({ ...crearCelda(), hidden: true, hiddenBy: { ...ancla } });
      extendidas.set(`${ancla.row},${ancla.col}`, ancla);
    } else {
      nueva.push(crearCelda());
    }
  }

  for (const filaActual of celdas) {
    for (const celda of filaActual) {
      if (celda.hiddenBy && celda.hiddenBy.row >= destino) {
        celda.hiddenBy = { row: celda.hiddenBy.row + 1, col: celda.hiddenBy.col };
      }
    }
  }
  for (const ancla of extendidas.values()) {
    celdas[ancla.row][ancla.col].rowSpan += 1;
  }
  celdas.splice(destino, 0, nueva);

  return { ...tabla, rows: celdas.length, cells: celdas };
}

export function agregarColumnaDespues(tabla: TableBlockContent, col: number): TableBlockContent {
  const destino = col + 1;
  const celdas = clonarCeldas(tabla.cells);
  const extendidas = new Map<string, CellRef>();
  const nuevas: TableCell[] = [];

  for (let fila = 0; fila < celdas.length; fila += 1) {
    const ancla = anclaDe(celdas, fila, col);
    const principal = celdas[ancla.row][ancla.col];
    if (ancla.col + principal.colSpan - 1 > col) {
      nuevas.push({ ...crearCelda(), hidden: true, hiddenBy: { ...ancla } });
      extendidas.set(`${ancla.row},${ancla.col}`, ancla);
    } else {
      nuevas.push(crearCelda());
    }
  }

  for (const filaActual of celdas) {
    for (const celda of filaActual) {
      if (celda.hiddenBy && celda.hiddenBy.col >= destino) {
        celda.hiddenBy = { row: celda.hiddenBy.row, col: celda.hiddenBy.col + 1 };
      }
    }
  }
  for (const ancla of extendidas.values()) {
    celdas[ancla.row][ancla.col].colSpan += 1;
  }
  celdas.forEach((filaActual, indice) => {
    filaActual.splice(destino, 0, nuevas[indice]);
  });

  const anchos = [...tabla.colWidths];
  anchos.splice(destino, 0, ANCHO_COLUMNA_PREDETERMINADO);
  return { ...tabla, cols: anchos.length, colWidths: anchos, cells: celdas };
}

export function siguienteCelda(
  tabla: TableBlockContent,
  fila: number,
  col: number,
): { tabla: TableBlockContent; fila: number; col: number } {
  const bloque = bloqueDe(tabla.cells, fila, col);
  let actual = tabla;
  let f = bloque.fila;
  let c = bloque.col + bloque.ancho;

  for (;;) {
    if (c >= actual.cols) {
      f += 1;
      c = 0;
    }
    if (f >= actual.rows) {
      actual = agregarFilaDespues(actual, actual.rows - 1);
    }
    if (!actual.cells[f][c].hidden) {
      return { tabla: actual, fila: f, col: c };
    }
    c += 1;
  }
}

export function mapearRango(
  celdas: TableCell[][],
  rango: Rango,
  transformar: (celda: TableCell) => TableCell,
): TableCell[][] {
  return celdas.map((fila, indiceFila) =>
    fila.map((celda, indiceCol) =>
      indiceFila >= rango.r1 && indiceFila <= rango.r2 && indiceCol >= rango.c1 && indiceCol <= rango.c2
        ? transformar(celda)
        : celda,
    ),
  );
}

export function aplicarBordes(
  celdas: TableCell[][],
  rango: Rango,
  modo: CellBorderMode,
): TableCell[][] {
  const area = expandirRango(celdas, rango);
  const copia = clonarCeldas(celdas);
  const todos = modo === 'all';
  const exterior = modo === 'outer';
  const inferior = modo === 'bottom';

  for (let fila = area.r1; fila <= area.r2; fila += 1) {
    for (let col = area.c1; col <= area.c2; col += 1) {
      const celda = copia[fila][col];
      if (celda.hidden) {
        continue;
      }
      const alto = Math.max(1, celda.rowSpan);
      const ancho = Math.max(1, celda.colSpan);
      celda.borders = {
        top: todos || (exterior && fila === area.r1),
        bottom: todos || ((exterior || inferior) && fila + alto - 1 === area.r2),
        left: todos || (exterior && col === area.c1),
        right: todos || (exterior && col + ancho - 1 === area.c2),
      };
    }
  }

  const fijar = (
    fila: number,
    col: number,
    lado: 'top' | 'right' | 'bottom' | 'left',
    valor: boolean,
  ): void => {
    const celda = copia[fila]?.[col];
    if (!celda) {
      return;
    }
    celda.borders[lado] = valor;
    const ancla = anclaDe(copia, fila, col);
    copia[ancla.row][ancla.col].borders[lado] = valor;
  };

  const bordeSuperior = todos || exterior;
  const bordeInferior = todos || exterior || inferior;
  const bordeLateral = todos || exterior;
  for (let col = area.c1; col <= area.c2; col += 1) {
    fijar(area.r1 - 1, col, 'bottom', bordeSuperior);
    fijar(area.r2 + 1, col, 'top', bordeInferior);
  }
  for (let fila = area.r1; fila <= area.r2; fila += 1) {
    fijar(fila, area.c1 - 1, 'right', bordeLateral);
    fijar(fila, area.c2 + 1, 'left', bordeLateral);
  }
  return copia;
}
