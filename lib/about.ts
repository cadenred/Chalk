// No imports: safe to use in the browser bundle.
/** Questions about the app itself ("what is chalk", "how do I use this") get the built-in tour. */
export function isAboutApp(q: string) {
  const s = q.toLowerCase().replace(/[?!.]+$/g, '').replace(/\s+/g, ' ').trim();
  return /^(what('?s| is| does)( this)? chalk( do| app)?|what (can|does) (this|the|chalk)( app)?( do)?|what can (you|chalk) do|how (do i|does this|does chalk|to) (use|work)( this| chalk| the app| it)?|how does (this|it|chalk|the app) work|what are you|who are you|what is this( app)?|help|tutorial|how chalk works)$/.test(s);
}
