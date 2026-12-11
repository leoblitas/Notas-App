import type { TableBlockContent, TableCell } from '../types/note';

type Scalar = number | string | boolean;

interface Matrix {
  kind: 'matrix';
  rows: Scalar[][];
}

type Value = Scalar | Matrix;

export const FORMULA_ERRORS = {
  DIV0: '#DIV/0!',
  REF: '#REF!',
  NAME: '#NOMBRE?',
  VALUE: '#VALOR!',
  SYNTAX: '#ERROR!',
  CYCLE: '#CICLO!',
  NA: '#N/D',
  MERGED: '#RANGO_COMBINADO',
  SPILL: '#DESBORDE!',
} as const;

export class FormulaError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.name = 'FormulaError';
    this.code = code;
  }
}

type Token =
  | { t: 'num'; v: number }
  | { t: 'str'; v: string }
  | { t: 'id'; v: string }
  | { t: 'op'; v: string }
  | { t: 'eof' };

type Node =
  | { k: 'num'; v: number }
  | { k: 'str'; v: string }
  | { k: 'ref'; row: number; col: number }
  | { k: 'range'; r1: number; c1: number; r2: number; c2: number }
  | { k: 'neg'; e: Node }
  | { k: 'bin'; op: string; l: Node; r: Node }
  | { k: 'call'; name: string; args: Node[] };

const NUMERO = /(\d+([.,]\d+)?|[.,]\d+)/y;
const IDENTIFICADOR = /[A-Za-zÁÉÍÓÚÑáéíóúñ_][A-Za-zÁÉÍÓÚÑáéíóúñ_0-9]*/y;
const REFERENCIA = /^([A-Za-z]+)(\d+)$/;
const OPERADORES_DOBLES = ['>=', '<=', '<>'];
const OPERADORES_SIMPLES = '+-*/();:<>=';

function tokenize(texto: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < texto.length) {
    const car = texto[i];

    if (/\s/.test(car)) {
      i += 1;
      continue;
    }

    if (/[0-9.,]/.test(car)) {
      NUMERO.lastIndex = i;
      const coincidencia = NUMERO.exec(texto);
      if (!coincidencia) {
        throw new FormulaError(FORMULA_ERRORS.SYNTAX);
      }
      tokens.push({ t: 'num', v: Number(coincidencia[0].replace(',', '.')) });
      i = NUMERO.lastIndex;
      continue;
    }

    if (car === '"') {
      let cadena = '';
      let j = i + 1;
      let cerrada = false;
      while (j < texto.length) {
        if (texto[j] === '"') {
          if (texto[j + 1] === '"') {
            cadena += '"';
            j += 2;
            continue;
          }
          cerrada = true;
          j += 1;
          break;
        }
        cadena += texto[j];
        j += 1;
      }
      if (!cerrada) {
        throw new FormulaError(FORMULA_ERRORS.SYNTAX);
      }
      tokens.push({ t: 'str', v: cadena });
      i = j;
      continue;
    }

    IDENTIFICADOR.lastIndex = i;
    const id = IDENTIFICADOR.exec(texto);
    if (id) {
      tokens.push({ t: 'id', v: id[0] });
      i = IDENTIFICADOR.lastIndex;
      continue;
    }

    const doble = texto.slice(i, i + 2);
    if (OPERADORES_DOBLES.includes(doble)) {
      tokens.push({ t: 'op', v: doble });
      i += 2;
      continue;
    }

    if (OPERADORES_SIMPLES.includes(car)) {
      tokens.push({ t: 'op', v: car });
      i += 1;
      continue;
    }

    throw new FormulaError(FORMULA_ERRORS.SYNTAX);
  }

  tokens.push({ t: 'eof' });
  return tokens;
}

function columnaDesdeLetras(letras: string): number {
  let indice = 0;
  for (const letra of letras.toUpperCase()) {
    indice = indice * 26 + (letra.charCodeAt(0) - 64);
  }
  return indice - 1;
}

function parseReferencia(id: string): { row: number; col: number } | null {
  const coincidencia = REFERENCIA.exec(id);
  if (!coincidencia) {
    return null;
  }
  const fila = Number(coincidencia[2]) - 1;
  if (fila < 0) {
    throw new FormulaError(FORMULA_ERRORS.REF);
  }
  return { row: fila, col: columnaDesdeLetras(coincidencia[1]) };
}

class Parser {
  private readonly tokens: Token[];
  private pos = 0;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  parse(): Node {
    const nodo = this.comparacion();
    if (this.peek().t !== 'eof') {
      throw new FormulaError(FORMULA_ERRORS.SYNTAX);
    }
    return nodo;
  }

  private peek(): Token {
    return this.tokens[this.pos];
  }

  private next(): Token {
    const token = this.tokens[this.pos];
    this.pos += 1;
    return token;
  }

  private esOperador(valor: string): boolean {
    const token = this.peek();
    return token.t === 'op' && token.v === valor;
  }

  private esperarOperador(valor: string): void {
    if (!this.esOperador(valor)) {
      throw new FormulaError(FORMULA_ERRORS.SYNTAX);
    }
    this.pos += 1;
  }

  private comparacion(): Node {
    const izquierda = this.suma();
    const token = this.peek();
    if (token.t === 'op' && ['>', '<', '>=', '<=', '=', '<>'].includes(token.v)) {
      this.pos += 1;
      const derecha = this.suma();
      return { k: 'bin', op: token.v, l: izquierda, r: derecha };
    }
    return izquierda;
  }

  private suma(): Node {
    let nodo = this.producto();
    for (;;) {
      const token = this.peek();
      if (token.t === 'op' && (token.v === '+' || token.v === '-')) {
        this.pos += 1;
        nodo = { k: 'bin', op: token.v, l: nodo, r: this.producto() };
      } else {
        return nodo;
      }
    }
  }

  private producto(): Node {
    let nodo = this.unario();
    for (;;) {
      const token = this.peek();
      if (token.t === 'op' && (token.v === '*' || token.v === '/')) {
        this.pos += 1;
        nodo = { k: 'bin', op: token.v, l: nodo, r: this.unario() };
      } else {
        return nodo;
      }
    }
  }

  private unario(): Node {
    if (this.esOperador('-')) {
      this.pos += 1;
      return { k: 'neg', e: this.unario() };
    }
    if (this.esOperador('+')) {
      this.pos += 1;
      return this.unario();
    }
    return this.primario();
  }

  private primario(): Node {
    const token = this.next();

    if (token.t === 'num') {
      return { k: 'num', v: token.v };
    }
    if (token.t === 'str') {
      return { k: 'str', v: token.v };
    }
    if (token.t === 'op' && token.v === '(') {
      const nodo = this.comparacion();
      this.esperarOperador(')');
      return nodo;
    }
    if (token.t === 'id') {
      return this.identificador(token.v);
    }
    throw new FormulaError(FORMULA_ERRORS.SYNTAX);
  }

  private identificador(id: string): Node {
    if (this.esOperador('(')) {
      this.pos += 1;
      const args: Node[] = [];
      if (!this.esOperador(')')) {
        args.push(this.comparacion());
        while (this.esOperador(';')) {
          this.pos += 1;
          args.push(this.comparacion());
        }
      }
      this.esperarOperador(')');
      return { k: 'call', name: id.toUpperCase(), args };
    }

    const inicio = parseReferencia(id);
    if (!inicio) {
      throw new FormulaError(FORMULA_ERRORS.NAME);
    }

    if (this.esOperador(':')) {
      this.pos += 1;
      const token = this.next();
      if (token.t !== 'id') {
        throw new FormulaError(FORMULA_ERRORS.SYNTAX);
      }
      const fin = parseReferencia(token.v);
      if (!fin) {
        throw new FormulaError(FORMULA_ERRORS.REF);
      }
      return {
        k: 'range',
        r1: Math.min(inicio.row, fin.row),
        c1: Math.min(inicio.col, fin.col),
        r2: Math.max(inicio.row, fin.row),
        c2: Math.max(inicio.col, fin.col),
      };
    }

    return { k: 'ref', row: inicio.row, col: inicio.col };
  }
}

interface Contexto {
  cells: TableCell[][];
  cache: Map<string, Scalar>;
  visiting: Set<string>;
}

function esMatriz(valor: Value): valor is Matrix {
  return typeof valor === 'object';
}

function parseLiteral(crudo: string): Scalar {
  const limpio = crudo.trim();
  if (limpio === '') {
    return '';
  }
  if (/^-?\d+([.,]\d+)?$/.test(limpio)) {
    return Number(limpio.replace(',', '.'));
  }
  return crudo;
}

function aNumero(valor: Scalar): number {
  if (typeof valor === 'number') {
    return valor;
  }
  if (typeof valor === 'boolean') {
    return valor ? 1 : 0;
  }
  if (valor.trim() === '') {
    return 0;
  }
  const literal = parseLiteral(valor);
  if (typeof literal === 'number') {
    return literal;
  }
  throw new FormulaError(FORMULA_ERRORS.VALUE);
}

function aEscalar(valor: Value): Scalar {
  if (!esMatriz(valor)) {
    return valor;
  }
  const planos: string[] = [];
  for (const fila of valor.rows) {
    for (const celda of fila) {
      planos.push(formatearEscalar(celda));
    }
  }
  return planos.join(', ');
}

function formatearEscalar(valor: Scalar): string {
  if (typeof valor === 'number') {
    return String(Math.round(valor * 1e10) / 1e10);
  }
  if (typeof valor === 'boolean') {
    return valor ? 'VERDADERO' : 'FALSO';
  }
  return valor;
}

function obtenerCelda(celdas: TableCell[][], fila: number, col: number): TableCell {
  const celda = celdas[fila]?.[col];
  if (!celda) {
    throw new FormulaError(FORMULA_ERRORS.REF);
  }
  return celda;
}

function valorCelda(ctx: Contexto, fila: number, col: number): Scalar {
  const celda = obtenerCelda(ctx.cells, fila, col);
  if (celda.hidden) {
    return '';
  }
  const clave = `${fila}:${col}`;

  const enCache = ctx.cache.get(clave);
  if (enCache !== undefined) {
    return enCache;
  }
  if (ctx.visiting.has(clave)) {
    throw new FormulaError(FORMULA_ERRORS.CYCLE);
  }

  let resultado: Scalar;
  if (celda.value.startsWith('=')) {
    ctx.visiting.add(clave);
    try {
      const arbol = new Parser(tokenize(celda.value.slice(1))).parse();
      resultado = aEscalar(evaluar(arbol, ctx));
    } finally {
      ctx.visiting.delete(clave);
    }
  } else {
    resultado = parseLiteral(celda.value);
  }

  ctx.cache.set(clave, resultado);
  return resultado;
}

function matrizDeRango(ctx: Contexto, r1: number, c1: number, r2: number, c2: number): Matrix {
  const filas: Scalar[][] = [];
  for (let fila = r1; fila <= r2; fila += 1) {
    const valores: Scalar[] = [];
    for (let col = c1; col <= c2; col += 1) {
      valores.push(valorCelda(ctx, fila, col));
    }
    filas.push(valores);
  }
  return { kind: 'matrix', rows: filas };
}

function recolectarRangos(nodo: Node, acumulado: Node[] = []): Node[] {
  if (nodo.k === 'range') {
    acumulado.push(nodo);
  } else if (nodo.k === 'neg') {
    recolectarRangos(nodo.e, acumulado);
  } else if (nodo.k === 'bin') {
    recolectarRangos(nodo.l, acumulado);
    recolectarRangos(nodo.r, acumulado);
  } else if (nodo.k === 'call') {
    for (const arg of nodo.args) {
      recolectarRangos(arg, acumulado);
    }
  }
  return acumulado;
}

function verificarSinCombinadas(ctx: Contexto, nodos: Node[]): void {
  for (const nodo of nodos) {
    if (nodo.k !== 'range') {
      continue;
    }
    for (let fila = nodo.r1; fila <= nodo.r2; fila += 1) {
      for (let col = nodo.c1; col <= nodo.c2; col += 1) {
        const celda = ctx.cells[fila]?.[col];
        if (celda && (celda.rowSpan > 1 || celda.colSpan > 1 || celda.hidden)) {
          throw new FormulaError(FORMULA_ERRORS.MERGED);
        }
      }
    }
  }
}

function rangoEnLimites(ctx: Contexto, nodo: Node): void {
  if (nodo.k !== 'range') {
    return;
  }
  const filas = ctx.cells.length;
  const columnas = ctx.cells[0]?.length ?? 0;
  if (nodo.r2 >= filas || nodo.c2 >= columnas) {
    throw new FormulaError(FORMULA_ERRORS.REF);
  }
}

function prioridadDeTipo(valor: Scalar): number {
  if (typeof valor === 'number') {
    return 0;
  }
  if (typeof valor === 'string') {
    return 1;
  }
  return 2;
}

function comparar(a: Scalar, b: Scalar, op: string): boolean {
  let izquierda = a;
  let derecha = b;

  if (izquierda === '' && typeof derecha === 'number') {
    izquierda = 0;
  }
  if (derecha === '' && typeof izquierda === 'number') {
    derecha = 0;
  }

  let orden: number;
  if (prioridadDeTipo(izquierda) !== prioridadDeTipo(derecha)) {
    orden = prioridadDeTipo(izquierda) - prioridadDeTipo(derecha);
  } else if (typeof izquierda === 'string' && typeof derecha === 'string') {
    const x = izquierda.toLowerCase();
    const y = derecha.toLowerCase();
    orden = x < y ? -1 : x > y ? 1 : 0;
  } else {
    const x = aNumero(izquierda);
    const y = aNumero(derecha);
    orden = x < y ? -1 : x > y ? 1 : 0;
  }

  switch (op) {
    case '=':
      return orden === 0;
    case '<>':
      return orden !== 0;
    case '>':
      return orden > 0;
    case '<':
      return orden < 0;
    case '>=':
      return orden >= 0;
    case '<=':
      return orden <= 0;
    default:
      throw new FormulaError(FORMULA_ERRORS.SYNTAX);
  }
}

function compararValores(izquierda: Value, derecha: Value, op: string): Value {
  if (!esMatriz(izquierda) && !esMatriz(derecha)) {
    return comparar(izquierda, derecha, op);
  }

  if (esMatriz(izquierda) && esMatriz(derecha)) {
    if (
      izquierda.rows.length !== derecha.rows.length ||
      (izquierda.rows[0]?.length ?? 0) !== (derecha.rows[0]?.length ?? 0)
    ) {
      throw new FormulaError(FORMULA_ERRORS.VALUE);
    }
    return {
      kind: 'matrix',
      rows: izquierda.rows.map((fila, i) =>
        fila.map((celda, j) => comparar(celda, derecha.rows[i][j], op)),
      ),
    };
  }

  if (esMatriz(izquierda)) {
    const escalar = derecha as Scalar;
    return {
      kind: 'matrix',
      rows: izquierda.rows.map((fila) => fila.map((celda) => comparar(celda, escalar, op))),
    };
  }

  const escalar = izquierda as Scalar;
  const matriz = derecha as Matrix;
  return {
    kind: 'matrix',
    rows: matriz.rows.map((fila) => fila.map((celda) => comparar(escalar, celda, op))),
  };
}

function numerosDe(valor: Value): number[] {
  if (esMatriz(valor)) {
    const numeros: number[] = [];
    for (const fila of valor.rows) {
      for (const celda of fila) {
        if (typeof celda === 'number') {
          numeros.push(celda);
        }
      }
    }
    return numeros;
  }
  if (typeof valor === 'number') {
    return [valor];
  }
  if (typeof valor === 'boolean') {
    return [valor ? 1 : 0];
  }
  if (valor.trim() === '') {
    return [];
  }
  return [aNumero(valor)];
}

function llamarFuncion(nodo: { name: string; args: Node[] }, ctx: Contexto): Value {
  switch (nodo.name) {
    case 'SUMA': {
      let total = 0;
      for (const arg of nodo.args) {
        for (const numero of numerosDe(evaluar(arg, ctx))) {
          total += numero;
        }
      }
      return total;
    }

    case 'CONTAR': {
      let cantidad = 0;
      for (const arg of nodo.args) {
        cantidad += numerosDe(evaluar(arg, ctx)).length;
      }
      return cantidad;
    }

    case 'FILTRAR': {
      if (nodo.args.length !== 2) {
        throw new FormulaError(FORMULA_ERRORS.SYNTAX);
      }
      const rangos = recolectarRangos(nodo.args[0]).concat(recolectarRangos(nodo.args[1]));
      verificarSinCombinadas(ctx, rangos);

      const datos = evaluar(nodo.args[0], ctx);
      const condicion = evaluar(nodo.args[1], ctx);
      if (!esMatriz(datos)) {
        throw new FormulaError(FORMULA_ERRORS.VALUE);
      }

      const aprobadas: boolean[] = [];
      if (esMatriz(condicion)) {
        if (condicion.rows.length !== datos.rows.length || (condicion.rows[0]?.length ?? 0) !== 1) {
          throw new FormulaError(FORMULA_ERRORS.VALUE);
        }
        for (const fila of condicion.rows) {
          aprobadas.push(fila[0] === true);
        }
      } else {
        for (let i = 0; i < datos.rows.length; i += 1) {
          aprobadas.push(condicion === true);
        }
      }

      const filas = datos.rows.filter((_, indice) => aprobadas[indice]);
      if (filas.length === 0) {
        throw new FormulaError(FORMULA_ERRORS.NA);
      }
      return { kind: 'matrix', rows: filas };
    }

    default:
      throw new FormulaError(FORMULA_ERRORS.NAME);
  }
}

function evaluar(nodo: Node, ctx: Contexto): Value {
  switch (nodo.k) {
    case 'num':
      return nodo.v;
    case 'str':
      return nodo.v;
    case 'ref':
      return valorCelda(ctx, nodo.row, nodo.col);
    case 'range':
      rangoEnLimites(ctx, nodo);
      return matrizDeRango(ctx, nodo.r1, nodo.c1, nodo.r2, nodo.c2);
    case 'neg':
      return -aNumero(aEscalar(evaluar(nodo.e, ctx)));
    case 'bin': {
      const izquierda = evaluar(nodo.l, ctx);
      const derecha = evaluar(nodo.r, ctx);
      if (['>', '<', '>=', '<=', '=', '<>'].includes(nodo.op)) {
        return compararValores(izquierda, derecha, nodo.op);
      }
      if (esMatriz(izquierda) || esMatriz(derecha)) {
        throw new FormulaError(FORMULA_ERRORS.VALUE);
      }
      const x = aNumero(izquierda);
      const y = aNumero(derecha);
      switch (nodo.op) {
        case '+':
          return x + y;
        case '-':
          return x - y;
        case '*':
          return x * y;
        case '/':
          if (y === 0) {
            throw new FormulaError(FORMULA_ERRORS.DIV0);
          }
          return x / y;
        default:
          throw new FormulaError(FORMULA_ERRORS.SYNTAX);
      }
    }
    case 'call':
      return llamarFuncion(nodo, ctx);
  }
}

function mostrarCelda(ctx: Contexto, fila: number, col: number): string {
  const celda = ctx.cells[fila][col];
  if (!celda.value.startsWith('=')) {
    return celda.value;
  }
  try {
    return formatearEscalar(valorCelda(ctx, fila, col));
  } catch (error) {
    if (error instanceof FormulaError) {
      return error.code;
    }
    return FORMULA_ERRORS.SYNTAX;
  }
}

export interface TableView {
  display: string[][];
  spilled: boolean[][];
}

export function computeTableView(tabla: TableBlockContent): TableView {
  const ctx: Contexto = { cells: tabla.cells, cache: new Map(), visiting: new Set() };
  const filas = tabla.cells.length;
  const display = tabla.cells.map((fila, indiceFila) =>
    fila.map((_, indiceColumna) => mostrarCelda(ctx, indiceFila, indiceColumna)),
  );
  const spilled = tabla.cells.map((fila) => fila.map(() => false));
  const reclamada = tabla.cells.map((fila) => fila.map(() => false));

  for (let fila = 0; fila < filas; fila += 1) {
    for (let col = 0; col < tabla.cells[fila].length; col += 1) {
      const celda = tabla.cells[fila][col];
      if (celda.hidden || !celda.value.startsWith('=')) {
        continue;
      }

      let valor: Value;
      try {
        valor = evaluar(new Parser(tokenize(celda.value.slice(1))).parse(), ctx);
      } catch {
        continue;
      }
      if (!esMatriz(valor)) {
        continue;
      }

      const datos = valor.rows;
      const alto = datos.length;
      const ancho = datos[0]?.length ?? 0;
      if (alto * ancho <= 1) {
        continue;
      }

      let libre = fila + alto <= filas && col + ancho <= tabla.cells[fila].length;
      for (let i = 0; libre && i < alto; i += 1) {
        for (let j = 0; libre && j < ancho; j += 1) {
          if (i === 0 && j === 0) {
            continue;
          }
          const destino = tabla.cells[fila + i][col + j];
          if (destino.hidden || destino.value.trim() !== '' || reclamada[fila + i][col + j]) {
            libre = false;
          }
        }
      }

      if (!libre) {
        display[fila][col] = FORMULA_ERRORS.SPILL;
        continue;
      }
      for (let i = 0; i < alto; i += 1) {
        for (let j = 0; j < ancho; j += 1) {
          display[fila + i][col + j] = formatearEscalar(datos[i][j]);
          reclamada[fila + i][col + j] = true;
          spilled[fila + i][col + j] = i !== 0 || j !== 0;
        }
      }
    }
  }

  return { display, spilled };
}

export function computeTableDisplay(tabla: TableBlockContent): string[][] {
  return computeTableView(tabla).display;
}
