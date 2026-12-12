const API_DRIVE = 'https://www.googleapis.com/drive/v3';
const API_SUBIDA = 'https://www.googleapis.com/upload/drive/v3';
const MIME_CARPETA = 'application/vnd.google-apps.folder';

export type TipoErrorDrive = 'red' | 'sin_autorizacion' | 'api';

export class ErrorDrive extends Error {
  readonly tipo: TipoErrorDrive;
  readonly estado: number | null;

  constructor(tipo: TipoErrorDrive, mensaje: string, estado: number | null = null) {
    super(mensaje);
    this.name = 'ErrorDrive';
    this.tipo = tipo;
    this.estado = estado;
  }
}

export interface ArchivoDrive {
  id: string;
  name: string;
}

interface ListaArchivos {
  files?: ArchivoDrive[];
  nextPageToken?: string;
}

function escaparConsulta(valor: string): string {
  return valor.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function solicitar(token: string, url: string, init: RequestInit = {}): Promise<Response> {
  let respuesta: Response;
  try {
    respuesta = await fetch(url, {
      ...init,
      headers: { ...(init.headers ?? {}), Authorization: `Bearer ${token}` },
    });
  } catch (error) {
    console.error('No se pudo contactar con Google Drive', error);
    throw new ErrorDrive('red', 'No se pudo conectar con Google Drive.');
  }

  if (respuesta.ok) {
    return respuesta;
  }

  let detalle = '';
  try {
    const cuerpo = (await respuesta.json()) as { error?: { message?: string } };
    detalle = cuerpo.error?.message ?? '';
  } catch {
    detalle = '';
  }
  if (respuesta.status === 401) {
    throw new ErrorDrive('sin_autorizacion', 'La sesión de Google expiró.', 401);
  }
  if (respuesta.status === 403 && /insufficient|scope|permission/i.test(detalle)) {
    throw new ErrorDrive(
      'sin_autorizacion',
      'Falta el permiso de Google Drive. Desconecta y vuelve a conectar la cuenta.',
      403,
    );
  }
  throw new ErrorDrive(
    'api',
    detalle !== '' ? `Google Drive: ${detalle}` : `Google Drive devolvió el error ${respuesta.status}.`,
    respuesta.status,
  );
}

export async function buscarArchivo(
  token: string,
  nombre: string,
  carpetaId: string | null,
  esCarpeta: boolean,
): Promise<ArchivoDrive | null> {
  const partes = [`name = '${escaparConsulta(nombre)}'`, 'trashed = false'];
  partes.push(esCarpeta ? `mimeType = '${MIME_CARPETA}'` : `mimeType != '${MIME_CARPETA}'`);
  partes.push(carpetaId === null ? "'root' in parents" : `'${escaparConsulta(carpetaId)}' in parents`);

  const parametros = new URLSearchParams({
    q: partes.join(' and '),
    fields: 'files(id,name)',
    pageSize: '10',
    spaces: 'drive',
  });
  const respuesta = await solicitar(token, `${API_DRIVE}/files?${parametros.toString()}`);
  const lista = (await respuesta.json()) as ListaArchivos;
  return lista.files?.[0] ?? null;
}

export async function asegurarCarpeta(
  token: string,
  nombre: string,
  padreId: string | null,
): Promise<string> {
  const existente = await buscarArchivo(token, nombre, padreId, true);
  if (existente) {
    return existente.id;
  }
  const respuesta = await solicitar(token, `${API_DRIVE}/files?fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify({
      name: nombre,
      mimeType: MIME_CARPETA,
      parents: padreId === null ? ['root'] : [padreId],
    }),
  });
  const creada = (await respuesta.json()) as { id: string };
  return creada.id;
}

export async function listarArchivos(token: string, carpetaId: string): Promise<ArchivoDrive[]> {
  const archivos: ArchivoDrive[] = [];
  let pagina: string | undefined;
  do {
    const parametros = new URLSearchParams({
      q: `'${escaparConsulta(carpetaId)}' in parents and trashed = false and mimeType != '${MIME_CARPETA}'`,
      fields: 'nextPageToken,files(id,name)',
      pageSize: '1000',
      spaces: 'drive',
    });
    if (pagina) {
      parametros.set('pageToken', pagina);
    }
    const respuesta = await solicitar(token, `${API_DRIVE}/files?${parametros.toString()}`);
    const lista = (await respuesta.json()) as ListaArchivos;
    archivos.push(...(lista.files ?? []));
    pagina = lista.nextPageToken;
  } while (pagina);
  return archivos;
}

export async function descargarTexto(token: string, archivoId: string): Promise<string> {
  const respuesta = await solicitar(
    token,
    `${API_DRIVE}/files/${encodeURIComponent(archivoId)}?alt=media`,
  );
  return respuesta.text();
}

export async function descargarBase64(token: string, archivoId: string): Promise<string> {
  const respuesta = await solicitar(
    token,
    `${API_DRIVE}/files/${encodeURIComponent(archivoId)}?alt=media`,
  );
  const blob = await respuesta.blob();
  return new Promise((resolver, rechazar) => {
    const lector = new FileReader();
    lector.onload = () => {
      const resultado = String(lector.result);
      resolver(resultado.slice(resultado.indexOf(',') + 1));
    };
    lector.onerror = () => rechazar(new Error('No se pudo leer el archivo descargado.'));
    lector.readAsDataURL(blob);
  });
}

interface SubidaArchivo {
  nombre: string;
  carpetaId: string;
  tipoMime: string;
  contenido: string;
  esBase64: boolean;
  archivoId?: string;
}

export async function subirArchivo(token: string, subida: SubidaArchivo): Promise<string> {
  const limite = `apuntes${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  const metadatos = subida.archivoId
    ? { name: subida.nombre }
    : { name: subida.nombre, parents: [subida.carpetaId] };

  const cabeceraMedia = subida.esBase64
    ? `Content-Type: ${subida.tipoMime}\r\nContent-Transfer-Encoding: base64\r\n\r\n`
    : `Content-Type: ${subida.tipoMime}\r\n\r\n`;

  const cuerpo =
    `--${limite}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadatos)}\r\n` +
    `--${limite}\r\n${cabeceraMedia}${subida.contenido}\r\n--${limite}--`;

  const url = subida.archivoId
    ? `${API_SUBIDA}/files/${encodeURIComponent(subida.archivoId)}?uploadType=multipart&fields=id`
    : `${API_SUBIDA}/files?uploadType=multipart&fields=id`;

  const respuesta = await solicitar(token, url, {
    method: subida.archivoId ? 'PATCH' : 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${limite}` },
    body: cuerpo,
  });
  const resultado = (await respuesta.json()) as { id: string };
  return resultado.id;
}
