let signedIn = false;
export function setSignedIn(value: boolean) {
  signedIn = value;
}
export function guestItems<T>({ items }: { items: T[] }) {
  return { items: signedIn ? [] : items };
}
