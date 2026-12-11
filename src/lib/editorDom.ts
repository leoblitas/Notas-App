const ETIQUETAS_PERMITIDAS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'SPAN', 'FONT', 'BR']);
const ETIQUETAS_DESCARTADAS = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'TEMPLATE']);
const PROPIEDADES_PERMITIDAS = new Set([
  'color',
  'font-weight',
  'font-style',
  'text-decoration',
  'text-decoration-line',
]);
const VALOR_SEGURO = /^[#\w\s(),.%-]+$/;

function filtrarEstilo(estilo: string): string {
  const conservadas: string[] = [];
  for (const declaracion of estilo.split(';')) {
    const separador = declaracion.indexOf(':');
    if (separador < 0) {
      continue;
    }
    const propiedad = declaracion.slice(0, separador).trim().toLowerCase();
    const valor = declaracion.slice(separador + 1).trim();
    if (PROPIEDADES_PERMITIDAS.has(propiedad) && VALOR_SEGURO.test(valor)) {
      conservadas.push(`${propiedad}: ${valor}`);
    }
  }
  return conservadas.join('; ');
}

function limpiarNodo(nodo: Node): void {
  for (const hijo of Array.from(nodo.childNodes)) {
    if (hijo.nodeType === Node.TEXT_NODE) {
      continue;
    }
    if (hijo.nodeType !== Node.ELEMENT_NODE) {
      nodo.removeChild(hijo);
      continue;
    }
    const elemento = hijo as HTMLElement;
    if (ETIQUETAS_DESCARTADAS.has(elemento.tagName)) {
      nodo.removeChild(elemento);
      continue;
    }
    if (!ETIQUETAS_PERMITIDAS.has(elemento.tagName)) {
      limpiarNodo(elemento);
      while (elemento.firstChild) {
        nodo.insertBefore(elemento.firstChild, elemento);
      }
      nodo.removeChild(elemento);
      continue;
    }
    for (const atributo of Array.from(elemento.attributes)) {
      if (atributo.name === 'style') {
        const estilo = filtrarEstilo(atributo.value);
        if (estilo === '') {
          elemento.removeAttribute('style');
        } else {
          elemento.setAttribute('style', estilo);
        }
      } else if (atributo.name === 'color') {
        if (!VALOR_SEGURO.test(atributo.value)) {
          elemento.removeAttribute('color');
        }
      } else {
        elemento.removeAttribute(atributo.name);
      }
    }
    limpiarNodo(elemento);
  }
}

export function sanearHtml(html: string): string {
  if (html === '') {
    return '';
  }
  const documento = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  limpiarNodo(documento.body);
  return documento.body.innerHTML;
}

export function htmlATexto(html: string): string {
  if (html === '') {
    return '';
  }
  const documento = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  return (documento.body.textContent ?? '').replace(/\u00a0/g, ' ');
}

export function obtenerOffsetCaret(elemento: HTMLElement): number | null {
  const seleccion = window.getSelection();
  if (!seleccion || seleccion.rangeCount === 0) {
    return null;
  }
  const rango = seleccion.getRangeAt(0);
  if (!elemento.contains(rango.startContainer)) {
    return null;
  }
  const previo = rango.cloneRange();
  previo.selectNodeContents(elemento);
  previo.setEnd(rango.startContainer, rango.startOffset);
  return previo.toString().length;
}

export function colocarCaret(elemento: HTMLElement, posicion: 'inicio' | 'fin' | number): void {
  const seleccion = window.getSelection();
  if (!seleccion) {
    return;
  }
  const rango = document.createRange();
  rango.selectNodeContents(elemento);

  if (posicion === 'inicio' || posicion === 0) {
    rango.collapse(true);
  } else if (posicion === 'fin') {
    rango.collapse(false);
  } else {
    const recorrido = document.createTreeWalker(elemento, NodeFilter.SHOW_TEXT);
    let acumulado = 0;
    let colocado = false;
    for (let nodo = recorrido.nextNode(); nodo !== null; nodo = recorrido.nextNode()) {
      const largo = nodo.textContent?.length ?? 0;
      if (acumulado + largo >= posicion) {
        rango.setStart(nodo, posicion - acumulado);
        rango.collapse(true);
        colocado = true;
        break;
      }
      acumulado += largo;
    }
    if (!colocado) {
      rango.collapse(false);
    }
  }

  seleccion.removeAllRanges();
  seleccion.addRange(rango);
}

function serializar(rango: Range): string {
  const contenedor = document.createElement('div');
  contenedor.appendChild(rango.cloneContents());
  return contenedor.textContent === '' && contenedor.querySelector('b,i,u,span,font,strong,em') === null
    ? ''
    : contenedor.innerHTML;
}

export function dividirEnCaret(elemento: HTMLElement): { antes: string; despues: string } {
  const seleccion = window.getSelection();
  if (!seleccion || seleccion.rangeCount === 0 || !elemento.contains(seleccion.anchorNode)) {
    return { antes: elemento.innerHTML, despues: '' };
  }
  const rango = seleccion.getRangeAt(0);

  const antes = document.createRange();
  antes.selectNodeContents(elemento);
  antes.setEnd(rango.startContainer, rango.startOffset);

  const despues = document.createRange();
  despues.selectNodeContents(elemento);
  despues.setStart(rango.endContainer, rango.endOffset);

  return { antes: serializar(antes), despues: serializar(despues) };
}

export function quitarColorSeleccion(elemento: HTMLElement): void {
  const seleccion = window.getSelection();
  if (!seleccion || seleccion.rangeCount === 0) {
    return;
  }
  const rango = seleccion.getRangeAt(0);
  if (!elemento.contains(rango.commonAncestorContainer)) {
    return;
  }

  const candidatos = Array.from(elemento.querySelectorAll<HTMLElement>('font, [style]'));
  for (const candidato of candidatos) {
    if (!rango.intersectsNode(candidato)) {
      continue;
    }
    candidato.removeAttribute('color');
    candidato.style.removeProperty('color');
    if (candidato.getAttribute('style') === '') {
      candidato.removeAttribute('style');
    }
    const sinAtributos = candidato.attributes.length === 0;
    if (sinAtributos && (candidato.tagName === 'FONT' || candidato.tagName === 'SPAN')) {
      const padre = candidato.parentNode;
      if (padre) {
        while (candidato.firstChild) {
          padre.insertBefore(candidato.firstChild, candidato);
        }
        padre.removeChild(candidato);
      }
    }
  }

  elemento.dispatchEvent(
    new InputEvent('input', { bubbles: true, inputType: 'formatForeColor' }),
  );
}
