import { useEffect, useLayoutEffect, useRef } from 'react';
import type { ClipboardEvent, CSSProperties } from 'react';
import type { PeticionFoco, TextBlock } from '../lib/blocks';
import { colocarCaret, dividirEnCaret, obtenerOffsetCaret } from '../lib/editorDom';
import { detectarAtajo } from '../lib/shortcuts';
import type { Atajo } from '../lib/shortcuts';
import type { TextBlockContent } from '../types/note';

interface TextBlockViewProps {
  bloque: TextBlock;
  numero: number;
  marcador: string;
  peticionFoco: PeticionFoco | null;
  onFocoAtendido: (token: number) => void;
  onFoco: (id: string) => void;
  onDesenfoque: () => void;
  onCambio: (id: string, contenido: TextBlockContent, forzar: boolean) => void;
  onAtajo: (id: string, atajo: Atajo, resto: string) => void;
  onEnter: (id: string, antes: string, despues: string) => void;
  onRetrocesoInicio: (id: string) => void;
  onPegarTexto: (id: string, texto: string) => void;
  onPegarImagen: (id: string, imagen: Blob) => void;
}

function estiloDeFormato(contenido: TextBlockContent): CSSProperties {
  const base: CSSProperties = { textAlign: contenido.align, fontSize: 'var(--tamano-base)' };
  if (contenido.format === 'h1') {
    return { ...base, fontSize: 'calc(var(--tamano-base) * 1.75)', fontWeight: 700 };
  }
  if (contenido.format === 'h2') {
    return { ...base, fontSize: 'calc(var(--tamano-base) * 1.4)', fontWeight: 600 };
  }
  if (contenido.format === 'checklist' && contenido.checked) {
    return { ...base, textDecoration: 'line-through', opacity: 0.6 };
  }
  return base;
}

export default function TextBlockView(props: TextBlockViewProps) {
  const { bloque, numero, marcador, peticionFoco } = props;
  const contenido = bloque.content;
  const referencia = useRef<HTMLDivElement>(null);
  const propsActuales = useRef(props);
  propsActuales.current = props;

  useLayoutEffect(() => {
    const elemento = referencia.current;
    if (elemento && elemento.innerHTML !== contenido.html) {
      elemento.innerHTML = contenido.html;
    }
  }, [contenido.html]);

  useEffect(() => {
    if (!peticionFoco || peticionFoco.id !== bloque.id) {
      return;
    }
    const elemento = referencia.current;
    if (!elemento) {
      return;
    }
    elemento.focus();
    colocarCaret(elemento, peticionFoco.posicion);
    elemento.scrollIntoView({ block: 'nearest' });
    propsActuales.current.onFocoAtendido(peticionFoco.token);
  }, [peticionFoco, bloque.id]);

  useEffect(() => {
    const elemento = referencia.current;
    if (!elemento) {
      return undefined;
    }

    const manejar = (evento: Event): void => {
      const entrada = evento as InputEvent;
      const actuales = propsActuales.current;
      const id = actuales.bloque.id;

      if (entrada.inputType === 'insertParagraph' || entrada.inputType === 'insertLineBreak') {
        entrada.preventDefault();
        const partes = dividirEnCaret(elemento);
        actuales.onEnter(id, partes.antes, partes.despues);
        return;
      }

      if (entrada.inputType === 'deleteContentBackward') {
        const seleccion = window.getSelection();
        if (seleccion && seleccion.isCollapsed && obtenerOffsetCaret(elemento) === 0) {
          entrada.preventDefault();
          actuales.onRetrocesoInicio(id);
        }
      }
    };

    elemento.addEventListener('beforeinput', manejar);
    return () => {
      elemento.removeEventListener('beforeinput', manejar);
    };
  }, []);

  function procesarEntrada(tipoEntrada: string, componiendo: boolean): void {
    const elemento = referencia.current;
    if (!elemento) {
      return;
    }
    const actuales = propsActuales.current;
    const actual = actuales.bloque.content;

    if (elemento.textContent === '' && elemento.innerHTML !== '') {
      elemento.innerHTML = '';
    }
    const texto = (elemento.textContent ?? '').replace(/\u00a0/g, ' ');

    if (!componiendo && actual.format === 'paragraph') {
      const caret = obtenerOffsetCaret(elemento);
      const atajo = caret === null ? null : detectarAtajo(texto, caret);
      if (atajo) {
        if (atajo.kind !== 'formato') {
          actuales.onAtajo(actuales.bloque.id, atajo, '');
          return;
        }
        const esPlano = elemento.children.length === 0;
        if (esPlano || texto.length === atajo.longitudPrefijo) {
          const resto = esPlano ? texto.slice(atajo.longitudPrefijo) : '';
          actuales.onAtajo(actuales.bloque.id, atajo, resto);
          return;
        }
      }
    }

    actuales.onCambio(
      actuales.bloque.id,
      { ...actual, html: elemento.innerHTML, text: texto },
      tipoEntrada.startsWith('format'),
    );
  }

  function alPegar(evento: ClipboardEvent<HTMLDivElement>): void {
    const datos = evento.clipboardData;
    const imagen = Array.from(datos.items).find(
      (elemento) => elemento.kind === 'file' && elemento.type.startsWith('image/'),
    );
    const archivo = imagen ? imagen.getAsFile() : null;
    evento.preventDefault();
    if (archivo) {
      props.onPegarImagen(bloque.id, archivo);
      return;
    }
    const texto = datos.getData('text/plain');
    if (texto !== '') {
      props.onPegarTexto(bloque.id, texto);
    }
  }

  const formato = contenido.format;

  return (
    <div className="flex items-start gap-2 py-0.5">
      {formato === 'checklist' && (
        <button
          type="button"
          role="checkbox"
          aria-checked={contenido.checked}
          aria-label="Marcar tarea como hecha"
          onClick={() => props.onCambio(bloque.id, { ...contenido, checked: !contenido.checked }, true)}
          className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 border-acento text-xs leading-none ${
            contenido.checked ? 'bg-acento text-white' : 'bg-transparent'
          }`}
        >
          {contenido.checked ? '✓' : ''}
        </button>
      )}
      {formato === 'bullet' && (
        <span aria-hidden="true" className="w-5 shrink-0 text-center text-texto">
          •
        </span>
      )}
      {formato === 'numbered' && (
        <span aria-hidden="true" className="min-w-[1.5rem] shrink-0 text-right text-texto">
          {numero}.
        </span>
      )}
      <div
        ref={referencia}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="false"
        aria-label="Bloque de texto"
        data-placeholder={marcador}
        spellCheck
        autoCapitalize="sentences"
        enterKeyHint="enter"
        onFocus={() => props.onFoco(bloque.id)}
        onBlur={props.onDesenfoque}
        onInput={(evento) => {
          const nativo = evento.nativeEvent as InputEvent;
          procesarEntrada(nativo.inputType ?? '', nativo.isComposing === true);
        }}
        onCompositionEnd={() => procesarEntrada('', false)}
        onPaste={alPegar}
        className="bloque-texto min-h-[1.5em] min-w-0 flex-1 break-words text-texto outline-none"
        style={estiloDeFormato(contenido)}
      />
    </div>
  );
}
