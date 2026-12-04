// Keeps Windows from sleeping while a clinic session is open, so the
// doctor's iPad can always reach the server. Released when it ends.
'use strict';

function createPowerKeeper(powerSaveBlocker) {
  let id = null;
  return {
    set(open) {
      if (open && id === null) {
        id = powerSaveBlocker.start('prevent-app-suspension');
        console.log('Clinic session open: the PC will not sleep.');
      } else if (!open && id !== null) {
        powerSaveBlocker.stop(id);
        id = null;
        console.log('No clinic session: the PC may sleep again.');
      }
    },
    isBlocking: () => id !== null && powerSaveBlocker.isStarted(id)
  };
}

module.exports = { createPowerKeeper };
