import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { registerCjkFont } from './pdf/ops';

let loaded: Promise<void> | undefined;

/** Loads the bundled Noto Sans KR once; ops.ts then uses it for any non-Latin text. */
export function ensureCjkFont(): Promise<void> {
  loaded ??= (async () => {
    const asset = Asset.fromModule(require('../assets/fonts/NotoSansKR-Regular.ttf'));
    await asset.downloadAsync();
    registerCjkFont(new Uint8Array(await new File(asset.localUri ?? asset.uri).arrayBuffer()));
  })().catch((e) => { loaded = undefined; throw e; });
  return loaded;
}
