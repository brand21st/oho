/** What was typed in a field, without spaces around it. */
export const typed = (values: FormData, name: string) => String(values.get(name) ?? '').trim()
