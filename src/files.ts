import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import type { Bytes, ImageInput } from './pdf/ops';

export interface PickedPdf { name: string; bytes: Bytes }

export async function pickPdfs(multiple: boolean): Promise<PickedPdf[]> {
  const res = await DocumentPicker.getDocumentAsync({
    type: 'application/pdf', multiple, copyToCacheDirectory: true,
  });
  if (res.canceled) return [];
  return Promise.all(res.assets.map(async (a) => ({
    name: a.name,
    bytes: new Uint8Array(await new File(a.uri).arrayBuffer()),
  })));
}

export async function pickImages(): Promise<ImageInput[]> {
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'], allowsMultipleSelection: true, quality: 1,
  });
  if (res.canceled) return [];
  return Promise.all(res.assets.map(async (a) => {
    const isPng = (a.mimeType ?? '').includes('png') || /\.png$/i.test(a.fileName ?? a.uri);
    return {
      bytes: new Uint8Array(await new File(a.uri).arrayBuffer()),
      type: isPng ? ('png' as const) : ('jpg' as const),
    };
  }));
}

export function saveToCache(name: string, bytes: Bytes): File {
  const file = new File(Paths.cache, name.replace(/[\\/:*?"<>|]/g, '_'));
  file.create({ overwrite: true });
  file.write(bytes);
  return file;
}

/** Opens the iOS share sheet ("Save to Files", AirDrop, Mail ...). */
export async function shareFile(file: File) {
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
  }
}

/** iOS Quick Look viewer. */
export async function previewFile(file: File) {
  await file.preview();
}

export function formatSize(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}
