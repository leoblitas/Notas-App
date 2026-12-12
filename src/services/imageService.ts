import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { newId } from '../lib/ids';
import {
  registrarManejadorCamara,
  registrarManejadorImagenPortapapeles,
} from '../lib/mediaTriggers';

export const LADO_MAXIMO_IMAGEN = 1280;
export const CALIDAD_WEBP = 0.78;
export const MIME_IMAGEN = 'image/webp';
const CARPETA_IMAGENES = 'images';
const LIMITE_GALERIA = 20;

export interface ImagenGuardada {
  uri: string;
  width: number;
  height: number;
}

interface ImagenDecodificada {
  fuente: CanvasImageSource;
  ancho: number;
  alto: number;
  liberar: () => void;
}

function esCancelacion(error: unknown): boolean {
  const mensaje = error instanceof Error ? error.message : String(error);
  return /cancel/i.test(mensaje);
}

function traducirError(error: unknown): Error {
  const mensaje = error instanceof Error ? error.message : String(error);
  if (/denied|permission/i.test(mensaje)) {
    return new Error('Falta el permiso de cámara o de fotos. Actívalo en los ajustes del teléfono.');
  }
  return error instanceof Error ? error : new Error(mensaje);
}

async function decodificar(blob: Blob): Promise<ImagenDecodificada> {
  if (typeof createImageBitmap === 'function') {
    try {
      const opciones = { imageOrientation: 'from-image' } as ImageBitmapOptions;
      const mapa = await createImageBitmap(blob, opciones);
      return {
        fuente: mapa,
        ancho: mapa.width,
        alto: mapa.height,
        liberar: () => mapa.close(),
      };
    } catch (error) {
      console.error('createImageBitmap falló; se usa <img> como alternativa', error);
    }
  }

  const direccion = URL.createObjectURL(blob);
  const imagen = new Image();
  imagen.decoding = 'async';
  await new Promise<void>((resolver, rechazar) => {
    imagen.onload = () => resolver();
    imagen.onerror = () => rechazar(new Error('No se pudo leer la imagen.'));
    imagen.src = direccion;
  });
  return {
    fuente: imagen,
    ancho: imagen.naturalWidth,
    alto: imagen.naturalHeight,
    liberar: () => URL.revokeObjectURL(direccion),
  };
}

export async function comprimirImagen(
  origen: Blob,
): Promise<{ blob: Blob; width: number; height: number }> {
  const decodificada = await decodificar(origen);
  try {
    if (decodificada.ancho <= 0 || decodificada.alto <= 0) {
      throw new Error('La imagen está vacía.');
    }
    const escala = Math.min(1, LADO_MAXIMO_IMAGEN / Math.max(decodificada.ancho, decodificada.alto));
    const width = Math.max(1, Math.round(decodificada.ancho * escala));
    const height = Math.max(1, Math.round(decodificada.alto * escala));

    const lienzo = document.createElement('canvas');
    lienzo.width = width;
    lienzo.height = height;
    const contexto = lienzo.getContext('2d');
    if (!contexto) {
      throw new Error('No se pudo preparar el lienzo para comprimir la imagen.');
    }
    contexto.imageSmoothingEnabled = true;
    contexto.imageSmoothingQuality = 'high';
    contexto.drawImage(decodificada.fuente, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolver) => {
      lienzo.toBlob(resolver, MIME_IMAGEN, CALIDAD_WEBP);
    });
    lienzo.width = 0;
    lienzo.height = 0;

    if (!blob || blob.type !== MIME_IMAGEN) {
      throw new Error('Este dispositivo no pudo generar imágenes WebP.');
    }
    return { blob, width, height };
  } finally {
    decodificada.liberar();
  }
}

function blobADataUrl(blob: Blob): Promise<string> {
  return new Promise((resolver, rechazar) => {
    const lector = new FileReader();
    lector.onload = () => resolver(String(lector.result));
    lector.onerror = () => rechazar(new Error('No se pudo leer la imagen comprimida.'));
    lector.readAsDataURL(blob);
  });
}

export async function guardarBlobComoImagen(origen: Blob): Promise<ImagenGuardada> {
  const comprimida = await comprimirImagen(origen);
  const dataUrl = await blobADataUrl(comprimida.blob);

  if (!Capacitor.isNativePlatform()) {
    return { uri: dataUrl, width: comprimida.width, height: comprimida.height };
  }

  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const resultado = await Filesystem.writeFile({
    path: `${CARPETA_IMAGENES}/${newId()}.webp`,
    data: base64,
    directory: Directory.Data,
    recursive: true,
  });
  return { uri: resultado.uri, width: comprimida.width, height: comprimida.height };
}

async function descargarComoBlob(direccion: string): Promise<Blob> {
  const respuesta = await fetch(direccion);
  if (!respuesta.ok) {
    throw new Error('No se pudo leer la foto capturada.');
  }
  return respuesta.blob();
}

export async function capturarConCamara(): Promise<ImagenGuardada | null> {
  try {
    const foto = await Camera.getPhoto({
      quality: 90,
      allowEditing: false,
      resultType: CameraResultType.Uri,
      source: CameraSource.Camera,
      correctOrientation: true,
      saveToGallery: false,
    });
    if (!foto.webPath) {
      return null;
    }
    return await guardarBlobComoImagen(await descargarComoBlob(foto.webPath));
  } catch (error) {
    if (esCancelacion(error)) {
      return null;
    }
    throw traducirError(error);
  }
}

export async function elegirDeGaleria(limite: number = LIMITE_GALERIA): Promise<ImagenGuardada[]> {
  try {
    const seleccion = await Camera.pickImages({ quality: 90, limit: limite });
    const guardadas: ImagenGuardada[] = [];
    for (const foto of seleccion.photos) {
      guardadas.push(await guardarBlobComoImagen(await descargarComoBlob(foto.webPath)));
    }
    return guardadas;
  } catch (error) {
    if (esCancelacion(error)) {
      return [];
    }
    throw traducirError(error);
  }
}

export async function leerImagenBase64(uri: string): Promise<{ data: string; mimeType: string }> {
  if (uri.startsWith('data:')) {
    const separador = uri.indexOf(',');
    const cabecera = uri.slice(5, separador);
    return { data: uri.slice(separador + 1), mimeType: cabecera.split(';')[0] || MIME_IMAGEN };
  }
  const archivo = await Filesystem.readFile({ path: uri });
  if (typeof archivo.data === 'string') {
    return { data: archivo.data, mimeType: MIME_IMAGEN };
  }
  const dataUrl = await blobADataUrl(archivo.data);
  return { data: dataUrl.slice(dataUrl.indexOf(',') + 1), mimeType: MIME_IMAGEN };
}

export async function eliminarImagen(uri: string): Promise<void> {
  if (uri.startsWith('data:') || !Capacitor.isNativePlatform()) {
    return;
  }
  try {
    await Filesystem.deleteFile({ path: uri });
  } catch (error) {
    console.error('No se pudo eliminar la imagen', error);
  }
}

export function registrarDisparadoresMedia(): () => void {
  registrarManejadorCamara(async (contexto) => {
    const foto = await capturarConCamara();
    if (!foto) {
      return;
    }
    contexto.insertarImagen(
      { uri: foto.uri, caption: '', width: foto.width, height: foto.height },
      contexto.despuesDeBloqueId,
    );
  });

  registrarManejadorImagenPortapapeles(async (contexto, imagen) => {
    const foto = await guardarBlobComoImagen(imagen);
    contexto.insertarImagen(
      { uri: foto.uri, caption: '', width: foto.width, height: foto.height },
      contexto.despuesDeBloqueId,
    );
  });

  return () => {
    registrarManejadorCamara(null);
    registrarManejadorImagenPortapapeles(null);
  };
}
