// The pharmacy screen shows whether the doctor's iPad is connected (Phase 8b).
'use strict';

const { test, expect } = require('./fixtures');
const { openDoctor, openPharmacy } = require('./helpers');

test("the pharmacy screen shows when the doctor's iPad connects and disconnects", async ({ pharmacy, doctor }) => {
  await openPharmacy(pharmacy);
  const presence = pharmacy.locator('#doctor-presence');
  await expect(presence).toHaveText("Doctor's iPad not connected");
  await expect(presence).not.toHaveClass(/presence--on/);

  await openDoctor(doctor);
  await expect(presence).toHaveText("Doctor's iPad connected");
  await expect(presence).toHaveClass(/presence--on/);

  await doctor.close();
  await expect(presence).toHaveText("Doctor's iPad not connected");
  // Outside the desktop app there is no address warning.
  await expect(pharmacy.locator('#address-warning')).toBeHidden();
});
