import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { jsPDF } from 'jspdf';
import { calcularNumeracion } from '../lib/blocks';
import { computeTableView } from '../lib/formulas';
import type { Block, Note, TableBlockContent, TextBlockContent } from '../types/note';
import { leerImagenBase64 } from './imageService';

type EstiloFuente = 'normal' | 'bold' | 'italic' | 'bolditalic';
type Rgb = [number, number, number];

interface Tramo {
  texto: string;
  negrita: boolean;
  cursiva: boolean;
  subrayado: boolean;
  color: Rgb | null;
}

interface Segmento {
  texto: string;
  x: number;
  ancho: number;
  tramo: Tramo;
}

const MARGEN = 42;
const MARGEN_INFERIOR = 48;
const INTERLINEADO = 1.32;
const TAMANO_BASE = 11;
const TAMANO_CELDA = 9.5;
const RELLENO_CELDA = 3.5;
const ALTO_MINIMO_FILA = 17;
const PX_A_PT = 0.75;
const COLOR_BORDE: Rgb = [110, 110, 120];
const COLOR_SUAVE: Rgb = [110, 110, 120];
const NEGRO: Rgb = [0, 0, 0];
const TEXTO_SOBRE_FONDO: Rgb = [24, 24, 27];

function limpiarTexto(texto: string): string {
  return texto
    .replace(/\u00a0/g, ' ')
    .replace(/[\u200b-\u200d\ufeff]/g, '')
    .replace(/[^\u0020-\u007e\u00a1-\u00ff\u2018\u2019\u201c\u201d\u2013\u2014\u2022\u2026\u20ac]/g, '?');
}

function parsearColor(valor: string | null | undefined): Rgb | null {
  if (!valor) {
    return null;
  }
  const texto = valor.trim().toLowerCase();
  const hexLargo = /^#([0-9a-f]{6})$/.exec(texto);
  if (hexLargo) {
    const n = parseInt(hexLargo[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const hexCorto = /^#([0-9a-f]{3})$/.exec(texto);
  if (hexCorto) {
    const [r, g, b] = hexCorto[1].split('').map((c) => parseInt(c + c, 16));
    return [r, g, b];
  }
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(texto);
  if (rgb) {
    return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])].map((c) => Math.min(255, c)) as Rgb;
  }
  const nombres: Record<string, Rgb> = {
    black: [0, 0, 0],
    white: [255, 255, 255],
    red: [220, 38, 38],
    blue: [37, 99, 235],
    green: [21, 128, 61],
    orange: [234, 88, 12],
    purple: [126, 34, 206],
    gray: [107, 114, 128],
    grey: [107, 114, 128],
  };
  return nombres[texto] ?? null;
}

function extraerTramos(html: string): Tramo[] {
  const tramos: Tramo[] = [];
  const documento = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');

  const recorrer = (nodo: Node, estilo: Omit<Tramo, 'texto'>): void => {
    if (nodo.nodeType === Node.TEXT_NODE) {
      const texto = nodo.textContent ?? '';
      if (texto !== '') {
        tramos.push({ texto, ...estilo });
      }
      return;
    }
    if (!(nodo instanceof HTMLElement)) {
      return;
    }
    const siguiente = { ...estilo };
    const etiqueta = nodo.tagName;
    if (etiqueta === 'B' || etiqueta === 'STRONG') {
      siguiente.negrita = true;
    }
    if (etiqueta === 'I' || etiqueta === 'EM') {
      siguiente.cursiva = true;
    }
    if (etiqueta === 'U') {
      siguiente.subrayado = true;
    }
    if (etiqueta === 'FONT') {
      siguiente.color = parsearColor(nodo.getAttribute('color')) ?? siguiente.color;
    }
    const peso = nodo.style.fontWeight;
    if (peso === 'bold' || (peso !== '' && Number(peso) >= 600)) {
      siguiente.negrita = true;
    }
    if (nodo.style.fontStyle === 'italic') {
      siguiente.cursiva = true;
    }
    if (/underline/.test(nodo.style.textDecoration) || /underline/.test(nodo.style.textDecorationLine)) {
      siguiente.subrayado = true;
    }
    siguiente.color = parsearColor(nodo.style.color) ?? siguiente.color;
    nodo.childNodes.forEach((hijo) => recorrer(hijo, siguiente));
  };

  documento.body.childNodes.forEach((hijo) =>
    recorrer(hijo, { negrita: false, cursiva: false, subrayado: false, color: null }),
  );
  return tramos;
}

function estiloDe(tramo: { negrita: boolean; cursiva: boolean }): EstiloFuente {
  if (tramo.negrita && tramo.cursiva) {
    return 'bolditalic';
  }
  if (tramo.negrita) {
    return 'bold';
  }
  return tramo.cursiva ? 'italic' : 'normal';
}

class Documento {
  readonly pdf: jsPDF;
  readonly anchoPagina: number;
  readonly altoPagina: number;
  readonly anchoUtil: number;
  y = MARGEN;

  constructor(pdf: jsPDF) {
    this.pdf = pdf;
    this.anchoPagina = pdf.internal.pageSize.getWidth();
    this.altoPagina = pdf.internal.pageSize.getHeight();
    this.anchoUtil = this.anchoPagina - MARGEN * 2;
  }

  get limiteInferior(): number {
    return this.altoPagina - MARGEN_INFERIOR;
  }

  nuevaPagina(): void {
    this.pdf.addPage();
    this.y = MARGEN;
  }

  asegurarEspacio(alto: number): void {
    if (this.y + alto > this.limiteInferior && this.y > MARGEN + 1) {
      this.nuevaPagina();
    }
  }

  medir(texto: string, tamano: number, estilo: EstiloFuente): number {
    this.pdf.setFont('helvetica', estilo);
    this.pdf.setFontSize(tamano);
    return this.pdf.getTextWidth(texto);
  }

  ajustarLineas(tramos: Tramo[], tamano: number, anchoMaximo: number, forzarNegrita: boolean): Segmento[][] {
    const lineas: Segmento[][] = [[]];
    let x = 0;

    for (const tramoOriginal of tramos) {
      const tramo: Tramo = forzarNegrita ? { ...tramoOriginal, negrita: true } : tramoOriginal;
      const estilo = estiloDe(tramo);
      const piezas = limpiarTexto(tramo.texto).split(/(\s+)/).filter((pieza) => pieza !== '');

      for (const pieza of piezas) {
        const esEspacio = /^\s+$/.test(pieza);
        const ancho = this.medir(pieza, tamano, estilo);
        const actual = lineas[lineas.length - 1];

        if (esEspacio) {
          if (actual.length > 0) {
            actual.push({ texto: ' ', x, ancho: this.medir(' ', tamano, estilo), tramo });
            x += this.medir(' ', tamano, estilo);
          }
          continue;
        }

        if (x + ancho > anchoMaximo && actual.length > 0) {
          while (actual.length > 0 && actual[actual.length - 1].texto === ' ') {
            actual.pop();
          }
          lineas.push([]);
          x = 0;
        }

        if (ancho > anchoMaximo) {
          let resto = pieza;
          while (resto !== '') {
            let corte = resto.length;
            while (corte > 1 && this.medir(resto.slice(0, corte), tamano, estilo) > anchoMaximo - x) {
              corte -= 1;
            }
            const fragmento = resto.slice(0, corte);
            const anchoFragmento = this.medir(fragmento, tamano, estilo);
            lineas[lineas.length - 1].push({ texto: fragmento, x, ancho: anchoFragmento, tramo });
            resto = resto.slice(corte);
            if (resto !== '') {
              lineas.push([]);
              x = 0;
            } else {
              x += anchoFragmento;
            }
          }
          continue;
        }

        lineas[lineas.length - 1].push({ texto: pieza, x, ancho, tramo });
        x += ancho;
      }
    }

    return lineas.map((linea) => {
      const copia = [...linea];
      while (copia.length > 0 && copia[copia.length - 1].texto === ' ') {
        copia.pop();
      }
      return copia;
    });
  }

  dibujarLinea(
    linea: Segmento[],
    origenX: number,
    anchoCaja: number,
    yBase: number,
    tamano: number,
    alineacion: 'left' | 'center' | 'right',
    colorPorDefecto: Rgb,
  ): void {
    const anchoLinea = linea.length === 0 ? 0 : linea[linea.length - 1].x + linea[linea.length - 1].ancho;
    const desplazamiento =
      alineacion === 'center' ? (anchoCaja - anchoLinea) / 2 : alineacion === 'right' ? anchoCaja - anchoLinea : 0;

    for (const segmento of linea) {
      const color = segmento.tramo.color ?? colorPorDefecto;
      this.pdf.setFont('helvetica', estiloDe(segmento.tramo));
      this.pdf.setFontSize(tamano);
      this.pdf.setTextColor(color[0], color[1], color[2]);
      const x = origenX + desplazamiento + segmento.x;
      this.pdf.text(segmento.texto, x, yBase);
      if (segmento.tramo.subrayado && segmento.texto.trim() !== '') {
        this.pdf.setDrawColor(color[0], color[1], color[2]);
        this.pdf.setLineWidth(0.5);
        this.pdf.line(x, yBase + 1.5, x + segmento.ancho, yBase + 1.5);
      }
    }
  }

  parrafo(
    tramos: Tramo[],
    tamano: number,
    sangria: number,
    alineacion: 'left' | 'center' | 'right',
    forzarNegrita: boolean,
    color: Rgb,
    marcador?: (yBase: number, alto: number) => void,
  ): void {
    const anchoCaja = this.anchoUtil - sangria;
    const lineas = this.ajustarLineas(tramos, tamano, anchoCaja, forzarNegrita);
    const altoLinea = tamano * INTERLINEADO;

    lineas.forEach((linea, indice) => {
      this.asegurarEspacio(altoLinea);
      const yBase = this.y + tamano;
      if (indice === 0 && marcador) {
        marcador(yBase, altoLinea);
      }
      this.dibujarLinea(linea, MARGEN + sangria, anchoCaja, yBase, tamano, alineacion, color);
      this.y += altoLinea;
    });
    if (lineas.length === 0) {
      this.y += altoLinea;
    }
  }
}

function dibujarBloqueTexto(doc: Documento, contenido: TextBlockContent, numero: number): void {
  const tramos = extraerTramos(contenido.html);
  const formato = contenido.format;
  const pdf = doc.pdf;

  if (formato === 'h1' || formato === 'h2') {
    const tamano = formato === 'h1' ? 20 : 15;
    doc.y += formato === 'h1' ? 8 : 5;
    doc.asegurarEspacio(tamano * INTERLINEADO * 2);
    doc.parrafo(tramos, tamano, 0, contenido.align, true, NEGRO);
    doc.y += 2;
    return;
  }

  const sangria = formato === 'paragraph' ? 0 : 20;
  const marcador =
    formato === 'bullet'
      ? (yBase: number): void => {
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(TAMANO_BASE);
          pdf.setTextColor(0, 0, 0);
          pdf.text('\u2022', MARGEN + 6, yBase);
        }
      : formato === 'numbered'
        ? (yBase: number): void => {
            pdf.setFont('helvetica', 'normal');
            pdf.setFontSize(TAMANO_BASE);
            pdf.setTextColor(0, 0, 0);
            pdf.text(`${numero}.`, MARGEN + 16, yBase, { align: 'right' });
          }
        : formato === 'checklist'
          ? (yBase: number): void => {
              const lado = 9;
              const arriba = yBase - lado + 1;
              pdf.setDrawColor(60, 60, 70);
              pdf.setLineWidth(0.8);
              pdf.rect(MARGEN + 3, arriba, lado, lado);
              if (contenido.checked) {
                pdf.setLineWidth(1.2);
                pdf.line(MARGEN + 5, arriba + 4.5, MARGEN + 7, arriba + 7);
                pdf.line(MARGEN + 7, arriba + 7, MARGEN + 11, arriba + 2);
              }
            }
          : undefined;

  const color: Rgb = formato === 'checklist' && contenido.checked ? COLOR_SUAVE : NEGRO;
  doc.parrafo(tramos, TAMANO_BASE, sangria, contenido.align, false, color, marcador);
  doc.y += 2;
}

function dibujarDivisor(doc: Documento): void {
  doc.asegurarEspacio(16);
  doc.y += 6;
  doc.pdf.setDrawColor(COLOR_BORDE[0], COLOR_BORDE[1], COLOR_BORDE[2]);
  doc.pdf.setLineWidth(0.7);
  doc.pdf.line(MARGEN, doc.y, MARGEN + doc.anchoUtil, doc.y);
  doc.y += 8;
}

interface CeldaVisible {
  fila: number;
  col: number;
  alto: number;
  ancho: number;
  anchoPt: number;
  lineas: Segmento[][];
  altoNecesario: number;
}

function dibujarTabla(doc: Documento, tabla: TableBlockContent): void {
  const vista = computeTableView(tabla).display;
  const naturales = tabla.colWidths.map((ancho) => ancho * PX_A_PT);
  const totalNatural = naturales.reduce((suma, ancho) => suma + ancho, 0);
  const escala = totalNatural > doc.anchoUtil ? doc.anchoUtil / totalNatural : 1;
  const anchos = naturales.map((ancho) => ancho * escala);
  const posicionesX: number[] = [];
  anchos.reduce((acumulado, ancho) => {
    posicionesX.push(MARGEN + acumulado);
    return acumulado + ancho;
  }, 0);

  const celdas: CeldaVisible[] = [];
  for (let fila = 0; fila < tabla.rows; fila += 1) {
    for (let col = 0; col < tabla.cols; col += 1) {
      const celda = tabla.cells[fila]?.[col];
      if (!celda || celda.hidden) {
        continue;
      }
      const alto = Math.max(1, celda.rowSpan);
      const ancho = Math.max(1, celda.colSpan);
      let anchoPt = 0;
      for (let k = col; k < Math.min(tabla.cols, col + ancho); k += 1) {
        anchoPt += anchos[k];
      }
      const texto = vista[fila]?.[col] ?? celda.value;
      const lineas = doc.ajustarLineas(
        [{ texto, negrita: false, cursiva: false, subrayado: false, color: null }],
        TAMANO_CELDA,
        Math.max(10, anchoPt - RELLENO_CELDA * 2),
        false,
      );
      const altoNecesario = Math.max(1, lineas.length) * TAMANO_CELDA * INTERLINEADO + RELLENO_CELDA * 2;
      celdas.push({ fila, col, alto, ancho, anchoPt, lineas, altoNecesario });
    }
  }

  const altosFila = Array.from({ length: tabla.rows }, () => ALTO_MINIMO_FILA);
  for (const celda of celdas.filter((candidata) => candidata.alto === 1)) {
    altosFila[celda.fila] = Math.max(altosFila[celda.fila], celda.altoNecesario);
  }
  const combinadas = celdas
    .filter((candidata) => candidata.alto > 1)
    .sort((a, b) => a.fila + a.alto - (b.fila + b.alto));
  for (const celda of combinadas) {
    const ultima = Math.min(tabla.rows - 1, celda.fila + celda.alto - 1);
    let suma = 0;
    for (let f = celda.fila; f <= ultima; f += 1) {
      suma += altosFila[f];
    }
    if (suma < celda.altoNecesario) {
      altosFila[ultima] += celda.altoNecesario - suma;
    }
  }

  const cortePermitido = Array.from({ length: tabla.rows }, () => true);
  for (const celda of celdas) {
    for (let f = celda.fila; f < celda.fila + celda.alto - 1 && f < tabla.rows; f += 1) {
      cortePermitido[f] = false;
    }
  }

  const grupos: Array<{ inicio: number; fin: number; alto: number }> = [];
  let inicio = 0;
  for (let fila = 0; fila < tabla.rows; fila += 1) {
    if (cortePermitido[fila] || fila === tabla.rows - 1) {
      let alto = 0;
      for (let f = inicio; f <= fila; f += 1) {
        alto += altosFila[f];
      }
      grupos.push({ inicio, fin: fila, alto });
      inicio = fila + 1;
    }
  }

  const pdf = doc.pdf;
  doc.y += 4;
  for (const grupo of grupos) {
    if (doc.y + grupo.alto > doc.limiteInferior && doc.y > MARGEN + 1) {
      doc.nuevaPagina();
    }
    const yGrupo = doc.y;
    const desplazamientos: number[] = [];
    let acumulado = 0;
    for (let f = grupo.inicio; f <= grupo.fin; f += 1) {
      desplazamientos[f] = acumulado;
      acumulado += altosFila[f];
    }

    for (const celda of celdas) {
      if (celda.fila < grupo.inicio || celda.fila > grupo.fin) {
        continue;
      }
      const datos = tabla.cells[celda.fila][celda.col];
      const x = posicionesX[celda.col];
      const y = yGrupo + desplazamientos[celda.fila];
      let alto = 0;
      for (let f = celda.fila; f < Math.min(tabla.rows, celda.fila + celda.alto); f += 1) {
        alto += altosFila[f];
      }

      const fondo = parsearColor(datos.bgColor);
      if (fondo) {
        pdf.setFillColor(fondo[0], fondo[1], fondo[2]);
        pdf.rect(x, y, celda.anchoPt, alto, 'F');
      }

      const colorTexto = parsearColor(datos.textColor) ?? (fondo ? TEXTO_SOBRE_FONDO : NEGRO);
      celda.lineas.forEach((linea, indice) => {
        const yBase = y + RELLENO_CELDA + TAMANO_CELDA + indice * TAMANO_CELDA * INTERLINEADO;
        doc.dibujarLinea(
          linea,
          x + RELLENO_CELDA,
          celda.anchoPt - RELLENO_CELDA * 2,
          yBase,
          TAMANO_CELDA,
          datos.align,
          colorTexto,
        );
      });

      pdf.setDrawColor(COLOR_BORDE[0], COLOR_BORDE[1], COLOR_BORDE[2]);
      pdf.setLineWidth(0.6);
      if (datos.borders.top) {
        pdf.line(x, y, x + celda.anchoPt, y);
      }
      if (datos.borders.bottom) {
        pdf.line(x, y + alto, x + celda.anchoPt, y + alto);
      }
      if (datos.borders.left) {
        pdf.line(x, y, x, y + alto);
      }
      if (datos.borders.right) {
        pdf.line(x + celda.anchoPt, y, x + celda.anchoPt, y + alto);
      }
    }
    doc.y = yGrupo + grupo.alto;
  }
  doc.y += 6;
}

async function imagenAJpeg(uri: string): Promise<{ datos: string; ancho: number; alto: number } | null> {
  try {
    const origen = await leerImagenBase64(uri);
    const direccion = `data:${origen.mimeType};base64,${origen.data}`;
    const imagen = new Image();
    await new Promise<void>((resolver, rechazar) => {
      imagen.onload = () => resolver();
      imagen.onerror = () => rechazar(new Error('No se pudo decodificar la imagen.'));
      imagen.src = direccion;
    });
    const lienzo = document.createElement('canvas');
    lienzo.width = imagen.naturalWidth;
    lienzo.height = imagen.naturalHeight;
    const contexto = lienzo.getContext('2d');
    if (!contexto || lienzo.width === 0 || lienzo.height === 0) {
      return null;
    }
    contexto.fillStyle = '#ffffff';
    contexto.fillRect(0, 0, lienzo.width, lienzo.height);
    contexto.drawImage(imagen, 0, 0);
    const datos = lienzo.toDataURL('image/jpeg', 0.85);
    const resultado = { datos, ancho: lienzo.width, alto: lienzo.height };
    lienzo.width = 0;
    lienzo.height = 0;
    return resultado;
  } catch (error) {
    console.error('No se pudo incrustar una imagen en el PDF', error);
    return null;
  }
}

async function dibujarImagen(doc: Documento, uri: string, pie: string): Promise<void> {
  const imagen = await imagenAJpeg(uri);
  if (!imagen) {
    doc.parrafo(
      [{ texto: '[Imagen no disponible]', negrita: false, cursiva: true, subrayado: false, color: COLOR_SUAVE }],
      TAMANO_BASE,
      0,
      'center',
      false,
      COLOR_SUAVE,
    );
    return;
  }
  const anchoMaximo = doc.anchoUtil;
  const altoMaximo = doc.altoPagina - MARGEN - MARGEN_INFERIOR - 30;
  const escala = Math.min(anchoMaximo / imagen.ancho, altoMaximo / imagen.alto, 1.5);
  const ancho = imagen.ancho * escala;
  const alto = imagen.alto * escala;

  doc.y += 4;
  doc.asegurarEspacio(alto);
  doc.pdf.addImage(imagen.datos, 'JPEG', MARGEN + (anchoMaximo - ancho) / 2, doc.y, ancho, alto);
  doc.y += alto + 4;

  if (pie.trim() !== '') {
    doc.parrafo(
      [{ texto: pie, negrita: false, cursiva: true, subrayado: false, color: COLOR_SUAVE }],
      9,
      0,
      'center',
      false,
      COLOR_SUAVE,
    );
  }
  doc.y += 4;
}

function nombreSeguro(titulo: string): string {
  const base = titulo
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 _-]+/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 60);
  return base === '' ? 'Nota' : base;
}

export async function generarPdfDeNota(nota: Note, bloques: Block[]): Promise<jsPDF> {
  const { jsPDF: JsPdf } = await import('jspdf');
  const pdf = new JsPdf({ unit: 'pt', format: 'a4', orientation: 'portrait', compress: true });
  const doc = new Documento(pdf);
  const titulo = nota.title.trim() !== '' ? nota.title.trim() : 'Nota sin título';

  doc.parrafo(
    [{ texto: titulo, negrita: true, cursiva: false, subrayado: false, color: null }],
    24,
    0,
    'left',
    true,
    NEGRO,
  );

  if (nota.tags.length > 0) {
    doc.parrafo(
      [{ texto: nota.tags.map((etiqueta) => `#${etiqueta}`).join('  '), negrita: false, cursiva: false, subrayado: false, color: null }],
      10,
      0,
      'left',
      false,
      COLOR_SUAVE,
    );
  }
  const fecha = new Intl.DateTimeFormat('es', { dateStyle: 'long', timeStyle: 'short' }).format(
    new Date(nota.updatedAt),
  );
  doc.parrafo(
    [{ texto: `Actualizada: ${fecha}`, negrita: false, cursiva: false, subrayado: false, color: null }],
    9,
    0,
    'left',
    false,
    COLOR_SUAVE,
  );
  doc.y += 4;
  pdf.setDrawColor(COLOR_BORDE[0], COLOR_BORDE[1], COLOR_BORDE[2]);
  pdf.setLineWidth(0.8);
  pdf.line(MARGEN, doc.y, MARGEN + doc.anchoUtil, doc.y);
  doc.y += 10;

  const numeracion = calcularNumeracion(bloques);
  for (let indice = 0; indice < bloques.length; indice += 1) {
    const bloque = bloques[indice];
    if (bloque.type === 'text') {
      dibujarBloqueTexto(doc, bloque.content, numeracion[indice]);
    } else if (bloque.type === 'table') {
      dibujarTabla(doc, bloque.content);
    } else if (bloque.type === 'image') {
      await dibujarImagen(doc, bloque.content.uri, bloque.content.caption);
    } else if (bloque.type === 'divider') {
      dibujarDivisor(doc);
    }
  }

  const total = pdf.getNumberOfPages();
  for (let pagina = 1; pagina <= total; pagina += 1) {
    pdf.setPage(pagina);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(COLOR_SUAVE[0], COLOR_SUAVE[1], COLOR_SUAVE[2]);
    pdf.text(`${pagina} / ${total}`, doc.anchoPagina / 2, doc.altoPagina - 24, { align: 'center' });
  }
  return pdf;
}

export async function exportarNotaAPdf(nota: Note, bloques: Block[]): Promise<void> {
  const pdf = await generarPdfDeNota(nota, bloques);
  const nombre = `${nombreSeguro(nota.title)}.pdf`;

  if (!Capacitor.isNativePlatform()) {
    pdf.save(nombre);
    return;
  }

  const dataUri = pdf.output('datauristring');
  const base64 = dataUri.slice(dataUri.indexOf(',') + 1);
  const archivo = await Filesystem.writeFile({
    path: `exports/${nombre}`,
    data: base64,
    directory: Directory.Cache,
    recursive: true,
  });

  await Share.share({
    title: nota.title.trim() !== '' ? nota.title.trim() : 'Nota',
    dialogTitle: 'Guardar o enviar el PDF',
    files: [archivo.uri],
  });
}
