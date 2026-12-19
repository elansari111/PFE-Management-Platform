export async function collectPages(load) {
  const first = await load(0)
  const rows = [...first.content]
  for (let page = 1; page < first.totalPages; page++) {
    const next = await load(page)
    rows.push(...next.content)
  }
  return rows
}
