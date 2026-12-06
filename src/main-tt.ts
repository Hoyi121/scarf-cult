import { bootWx } from './main-wx';
import type { WxApi } from './platform/adapter';

declare global {
  var tt: WxApi | undefined;
}

const ttApi = globalThis.tt;
if (ttApi !== undefined) bootWx(ttApi);
