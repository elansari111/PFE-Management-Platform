// Format : <date> <NIVEAU> <message> (le niveau est lu par Promtail)
const write = (stream, level, message) => stream(`${new Date().toISOString()} ${level} ${message}`)

export const logger = {
  info: (message) => write(console.log, 'INFO', message),
  warn: (message) => write(console.warn, 'WARN', message),
  error: (message) => write(console.error, 'ERROR', message),
}
