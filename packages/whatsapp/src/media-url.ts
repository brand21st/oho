import { WhatsAppError } from './errors.js'

const META_MEDIA_HOSTS = ['.fbsbx.com', '.fbcdn.net', '.whatsapp.net']

// Downloads carry the access token, so a link or redirect may only point to Meta.
export function parseMediaUrl(raw: string, base?: string): URL {
  const url = URL.parse(raw, base)
  if (
    url?.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    !META_MEDIA_HOSTS.some((suffix) => url.hostname.endsWith(suffix))
  ) {
    throw new WhatsAppError('UNSAFE_MEDIA_LINK', 'The media link does not point to Meta')
  }
  return url
}
