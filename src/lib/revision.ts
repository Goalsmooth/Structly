/** Revisionsrækkefølge: første udgivelse "-", derefter A, B, C … (lille modul, så klientkode ikke trækker skabelonerne med). */
export const naesteRevision = (r: string | null | undefined) =>
  !r ? '-' : r === '-' ? 'A' : /^[A-Y]$/.test(r) ? String.fromCharCode(r.charCodeAt(0) + 1) : `${r}1`;
