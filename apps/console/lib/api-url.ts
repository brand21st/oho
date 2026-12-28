export const apiUrl = () => process.env.API_URL || 'http://127.0.0.1:4000'
/** The public address of photos. Locally the API gives them. */
export const mediaUrl = () => process.env.MEDIA_URL || `${apiUrl()}/media`
/** The website for guests. */
export const webUrl = () => process.env.WEB_URL || 'http://localhost:3000'
