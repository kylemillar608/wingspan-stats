// Which Google Sheet to read. By default it's the one in config.js, but another
// group can use the same site with their own sheet by adding its "Publish to
// web" ID to the address:
//
//   https://…/wingspan-stats/?sheet=2PACX-1v…           (first tab)
//   https://…/wingspan-stats/?sheet=2PACX-1v…&gid=123   (another tab)
//
// Only a bare published ID is accepted, never a full URL, so the site can only
// ever read from docs.google.com.

import { CONFIG } from './config.js';
import { LoadError } from './loader.js';

const ID_RE = /^2PACX-[A-Za-z0-9_-]{20,200}$/;
const GID_RE = /^\d{1,12}$/;
const BASE = 'https://docs.google.com/spreadsheets/d/e/';

// { csvUrl, sheetUrl, isDefault, error, query }. `query` is the "?sheet=…"
// part to carry over onto links within the site ('' for the default sheet).
export function resolveSource(search) {
  const params = new URLSearchParams(search);
  const id = (params.get('sheet') || '').trim();
  if (!id) return { csvUrl: CONFIG.csvUrl, sheetUrl: CONFIG.sheetUrl, isDefault: true, error: null, query: '' };

  const gid = (params.get('gid') || '0').trim();
  if (!ID_RE.test(id) || !GID_RE.test(gid)) {
    return {
      csvUrl: null,
      sheetUrl: null,
      isDefault: false,
      query: '',
      error: new LoadError('That sheet link isn’t valid', 'The “sheet” part of this address isn’t a Google Sheets “Publish to web” ID.', [
        'It should look like ?sheet=2PACX-1v… — the part between /d/e/ and /pub in the published CSV link.',
        'If the scores aren’t on the first tab, add &gid= followed by the number from that link.',
      ]),
    };
  }

  const tab = `gid=${gid}&single=true`;
  return {
    csvUrl: `${BASE}${id}/pub?${tab}&output=csv`,
    sheetUrl: `${BASE}${id}/pubhtml?${tab}`,
    isDefault: false,
    error: null,
    query: `sheet=${id}${gid === '0' ? '' : `&gid=${gid}`}`,
  };
}
