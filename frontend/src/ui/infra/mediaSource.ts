import { localLibraryStreamURL } from "./localLibrary";

export async function loopbackProxyUrl(url: string): Promise<string> {
  try {
    return (await localLibraryStreamURL(url)) || url;
  } catch {
    return url;
  }
}
