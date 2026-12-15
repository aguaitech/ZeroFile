const { check } = require('./network')
const { failure } = require('./i18n')

// Decisions live only for the lifetime of one transfer (including nested files).
// Waiting workers consult the saved choice after the preceding prompt closes.
function conflictResolver(prompt) {
  let all,
    pending = Promise.resolve()
  return (details, signal) => {
    const next = pending.then(async () => {
      signal?.throwIfAborted()
      const choice = all || (typeof prompt === 'string' ? prompt : null)
      const { action, applyAll } = choice ? { action: choice } : await prompt(details, signal)
      signal?.throwIfAborted()
      check(['skip', 'rename', 'overwrite'].includes(action), 'invalid')
      if (applyAll && details.multiple) all = action
      if (action === 'overwrite' && !details.existing.revision)
        throw failure('upgradeTarget', 'ENOTSUP')
      return action
    })
    pending = next.then(
      () => {},
      () => {},
    )
    return next
  }
}

function numberedPath(api, dest, index) {
  const { dir, name, ext } = api.parse(dest)
  return api.join(dir, name + ' (' + index + ')' + ext)
}

module.exports = { conflictResolver, numberedPath }
