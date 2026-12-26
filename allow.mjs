import { issue,revoke } from './approval.mjs'
process.umask(0o077)
const [role,task,ttl,...scopes]=process.argv.slice(2)
try {
  if (ttl==='revoke') { revoke(role,task); console.log('Revoked') }
  else console.log(JSON.stringify(issue(role,task,Number(ttl),scopes)))
} catch {
  console.error('Use allow.mjs dot|hermes TASK 1..3600 read view input save install:FILE.apk ensure:PACKAGE or allow.mjs ROLE TASK revoke. Check private permissions and inbox.')
  process.exitCode=1
}
