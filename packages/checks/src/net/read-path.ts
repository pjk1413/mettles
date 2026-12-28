const skipWords = ["logout", "signout", "delete", "unsubscribe", "/cart/add"];

export function safeReadPath(url: URL): boolean {
  let path = url.pathname.toLowerCase();
  for (let round = 0; round < 2; round++) {
    path = path.replace(/%([a-f0-9]{2})/gi, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16))).toLowerCase();
  }
  return !skipWords.some(word => path.includes(word));
}
