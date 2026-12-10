# I will only update when i need a feature!

# 

# Strongbox 1.2

A local password manager extension (Manifest V3) for Helium, Chrome and other Chromium browsers.



## Install / update

1. Unzip the folder somewhere permanent (the browser reads it from disk).
2. Open `helium://extensions` (or `chrome://extensions`) and turn on Developer mode.
3. Click "Load unpacked" and pick the `strongbox` folder. If you already loaded the old version, click the reload icon on its card instead.
4. If you saved logins in version 1.0, open the popup once and enter the old master password to move them. After that nothing asks for it.
5. 

## How it works

* Click a sign-in field on any site and a dropdown lists your saved logins for that site's domain (all google.com accounts on a Google page, for example). Pick one to fill it. Arrow keys, Enter and Escape work.
* Two-step sign-ins (Google, Microsoft): pick a login on the email step and the password fills when its box appears.
* Nothing fills until you pick a login, and only logins for the page's own domain are offered.
* The popup lists the current site's logins first, with Fill, copy username and copy password. Copied passwords clear after 30 seconds.
* Save and update: when you sign in, sign up or change a password, Strongbox compares it with what's saved for that website **and username**.

  * New username on the site: offers to save it as a new login.
  * Same username, different password: offers to update that login. Other usernames on the site are never touched.
  * Same username, same password: does nothing.
  * Change-password pages with no username box: the old password you typed picks the right login; if that's unclear it asks which one.
  * Failed sign-ins (the form is still showing afterwards) are not saved.
  * Every replaced password is kept (last 5) under "Previous passwords" when you edit the login.
* Settings: switch page suggestions off, turn save/update off, turn on "Save and update without asking" (shows a notice with Undo), clear the "never save" sites, export or import CSV.
* 

## Security note

There is no master password or lock. Logins are stored unencrypted in this browser profile, so anyone who can open your Windows account or the profile folder can read them. Exported CSV files are plain text too.

