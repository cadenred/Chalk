import 'server-only';

/** Browser family and platform from a user-agent string. Nothing else is kept. */
export function browserOf(ua: string): { browser: string; platform: string } {
  const u = ua || '';
  const platform = /iPhone|iPad|iPod/i.test(u) ? 'ios' : /Android/i.test(u) ? 'android' : /Windows/i.test(u) ? 'windows' : /Macintosh|Mac OS/i.test(u) ? 'mac' : /Linux|CrOS/i.test(u) ? 'linux' : 'other';
  let browser = 'other';
  if (/FBAN|FBAV|FB_IAB|Instagram|Line\/|MicroMessenger|Snapchat|TikTok|musical_ly|Twitter|LinkedInApp|Pinterest/i.test(u)) browser = 'in-app';
  else if (/; wv\)|\bwv\b/i.test(u)) browser = 'in-app';
  else if (/Edg(e|A|iOS)?\//.test(u)) browser = 'edge';
  else if (/OPR\/|Opera|OPiOS/.test(u)) browser = 'opera';
  else if (/SamsungBrowser/.test(u)) browser = 'samsung';
  else if (/Firefox|FxiOS/.test(u)) browser = 'firefox';
  else if (/CriOS|Chrome\//.test(u)) browser = 'chrome';
  else if (/Safari\//.test(u)) browser = 'safari';
  return { browser, platform };
}
