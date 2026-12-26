/** Settings of the local development database started by dev-server.ts. Not used anywhere else. */
export const LOCAL_DB = {
  port: 54329,
  password: 'easybook-local',
  ownerUrl: 'postgres://postgres:easybook-local@127.0.0.1:54329/easybook',
  appUrl: 'postgres://easybook_app:easybook-local@127.0.0.1:54329/easybook',
} as const
