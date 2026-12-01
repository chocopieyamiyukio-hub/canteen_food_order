/*
 * ============================================================
 * UTYCC CANTEEN - CUSTOMER AUTHENTICATION
 * ============================================================
 *
 * Features:
 *
 * 1. Registration
 *    - Full name
 *    - Phone number
 *    - Password
 *    - Duplicate phone protection
 *    - LocalStorage persistence
 *
 * 2. Login
 *    - Phone number
 *    - Password verification
 *    - Login persistence
 *
 * 3. Logout
 *    - Remove current login session
 *    - Keep registered account
 *    - Return to Home page
 *
 * ============================================================
 */

(function () {

  'use strict';


  /* ========================================================
     STORAGE KEYS
     ======================================================== */

  const USERS_KEY =
      'utyccCanteenUsers';

  const CURRENT_USER_KEY =
      'utyccCanteenUser';

  const CURRENT_USER_OBJECT_KEY =
      'utyccCurrentUser';



  /* ========================================================
     GET REGISTERED USERS
     ======================================================== */

  function getRegisteredUsers() {

      try {

          const savedUsers =
              localStorage.getItem(
                  USERS_KEY
              );


          if (!savedUsers) {

              return [];

          }


          const users =
              JSON.parse(savedUsers);


          if (!Array.isArray(users)) {

              return [];

          }


          return users;

      } catch (error) {

          console.error(
              'Unable to read registered users:',
              error
          );

          return [];

      }

  }



  /* ========================================================
     SAVE REGISTERED USERS
     ======================================================== */

  function saveRegisteredUsers(users) {

      try {

          localStorage.setItem(
              USERS_KEY,
              JSON.stringify(users)
          );

          return true;

      } catch (error) {

          console.error(
              'Unable to save registered users:',
              error
          );


          showNotification(
              'Unable to save your account. Please try again.',
              'error'
          );


          return false;

      }

  }



  /* ========================================================
     NORMALIZE PHONE
     ======================================================== */

  function normalizePhone(phone) {

      let value =
          String(phone || '')
              .trim();


      value =
          value.replace(
              /\D/g,
              ''
          );


      /*
       * Convert:
       *
       * 959123456789
       *
       * to:
       *
       * 09123456789
       */
      if (
          value.startsWith('959')
      ) {

          value =
              '0' +
              value.substring(2);

      }


      return value;

  }



  /* ========================================================
     VALIDATE PHONE
     ======================================================== */

  function isValidPhone(phone) {

      const normalizedPhone =
          normalizePhone(phone);


      return /^09\d{7,9}$/.test(
          normalizedPhone
      );

  }



  /* ========================================================
     CLEAN NAME
     ======================================================== */

  function cleanName(name) {

      return String(name || '')
          .trim()
          .replace(
              /\s+/g,
              ' '
          );

  }



  /* ========================================================
     VALIDATE NAME
     ======================================================== */

  function isValidName(name) {

      return (
          cleanName(name).length >= 2
      );

  }



  /* ========================================================
     VALIDATE PASSWORD
     ======================================================== */

  function isValidPassword(password) {

      return (
          String(password || '')
              .length >= 6
      );

  }



  /* ========================================================
     NOTIFICATION
     ======================================================== */

  function showNotification(
      message,
      type
  ) {

      let notification =
          document.querySelector(
              '.auth-registration-notification'
          );


      if (!notification) {

          notification =
              document.createElement(
                  'div'
              );


          notification.className =
              'auth-registration-notification';


          notification.setAttribute(
              'role',
              'status'
          );


          notification.setAttribute(
              'aria-live',
              'polite'
          );


          notification.style.position =
              'fixed';

          notification.style.left =
              '50%';

          notification.style.bottom =
              '30px';

          notification.style.transform =
              'translateX(-50%) translateY(20px)';

          notification.style.zIndex =
              '999999';

          notification.style.maxWidth =
              'calc(100% - 40px)';

          notification.style.padding =
              '14px 22px';

          notification.style.borderRadius =
              '12px';

          notification.style.fontFamily =
              'Arial, sans-serif';

          notification.style.fontSize =
              '14px';

          notification.style.fontWeight =
              '700';

          notification.style.textAlign =
              'center';

          notification.style.boxShadow =
              '0 10px 30px rgba(0,0,0,0.20)';

          notification.style.opacity =
              '0';

          notification.style.transition =
              'opacity 0.25s ease, transform 0.25s ease';


          document.body.appendChild(
              notification
          );

      }


      if (type === 'success') {

          notification.style.background =
              '#15803d';

          notification.style.color =
              '#ffffff';

          notification.style.border =
              '1px solid #166534';

      }

      else if (type === 'error') {

          notification.style.background =
              '#dc2626';

          notification.style.color =
              '#ffffff';

          notification.style.border =
              '1px solid #b91c1c';

      }

      else {

          notification.style.background =
              '#1e293b';

          notification.style.color =
              '#ffffff';

          notification.style.border =
              '1px solid #0f172a';

      }


      notification.textContent =
          message;


      requestAnimationFrame(
          function () {

              notification.style.opacity =
                  '1';

              notification.style.transform =
                  'translateX(-50%) translateY(0)';

          }
      );


      clearTimeout(
          notification.hideTimer
      );


      notification.hideTimer =
          setTimeout(
              function () {

                  notification.style.opacity =
                      '0';

                  notification.style.transform =
                      'translateX(-50%) translateY(20px)';

              },
              3500
          );

  }



  /* ========================================================
     CLOSE AUTH MODAL
     ======================================================== */

  function closeAuthenticationModal() {

      const layer =
          document.querySelector(
              '#sharedAuth'
          );


      if (!layer) {

          return;

      }


      layer.classList.remove(
          'is-open'
      );


      layer.hidden = true;


      document.body.style.overflow =
          '';

  }



  /* ========================================================
     CONFIGURE AUTH INPUTS
     ======================================================== */

  function configureAuthInputs() {

      const authLayer =
          document.querySelector(
              '#sharedAuth'
          );


      if (!authLayer) {

          return;

      }


      authLayer
          .querySelectorAll(
              'input[name="phone"]'
          )
          .forEach(
              function (input) {

                  input.setAttribute(
                      'autocomplete',
                      'off'
                  );

              }
          );


      authLayer
          .querySelectorAll(
              'form[data-auth-form]'
          )
          .forEach(
              function (form) {

                  form.setAttribute(
                      'autocomplete',
                      'off'
                  );

              }
          );

  }



  /* ========================================================
     REGISTRATION
     ======================================================== */

  function registerUser(form) {

      if (!form) {

          return false;

      }


      const nameInput =
          form.elements.name;

      const phoneInput =
          form.elements.phone;

      const passwordInput =
          form.elements.password;


      if (
          !nameInput ||
          !phoneInput ||
          !passwordInput
      ) {

          showNotification(
              'Registration form could not be loaded correctly.',
              'error'
          );

          return false;

      }


      const name =
          cleanName(
              nameInput.value
          );


      const phone =
          normalizePhone(
              phoneInput.value
          );


      const password =
          String(
              passwordInput.value || ''
          );


      if (
          !isValidName(name)
      ) {

          showNotification(
              'Please enter your full name.',
              'error'
          );


          nameInput.focus();

          return false;

      }


      if (
          !isValidPhone(phone)
      ) {

          showNotification(
              'Please enter a valid Myanmar phone number, for example 09123456789.',
              'error'
          );


          phoneInput.focus();

          return false;

      }


      if (
          !isValidPassword(password)
      ) {

          showNotification(
              'Password must contain at least 6 characters.',
              'error'
          );


          passwordInput.focus();

          return false;

      }


      const users =
          getRegisteredUsers();


      const duplicate =
          users.some(
              function (user) {

                  if (
                      !user ||
                      !user.phone
                  ) {

                      return false;

                  }


                  return (
                      normalizePhone(
                          user.phone
                      ) === phone
                  );

              }
          );


      if (duplicate) {

          showNotification(
              'This phone number is already registered. Please use another phone number or log in.',
              'error'
          );


          phoneInput.focus();

          return false;

      }


      const newUser = {

          id:
              'user-' +
              Date.now() +
              '-' +
              Math.random()
                  .toString(36)
                  .substring(2, 8),

          name:
              name,

          phone:
              phone,

          password:
              password,

          createdAt:
              new Date().toISOString()

      };


      users.push(
          newUser
      );


      const saved =
          saveRegisteredUsers(
              users
          );


      if (!saved) {

          return false;

      }


      /*
       * Registration is also the first login.
       *
       * This is important for the UTYCC customer flow: after
       * creating an account, the customer should immediately be
       * treated as signed in instead of seeing the Sign In button
       * again.  Store both the simple profile value used by the
       * shared navigation and the full current-user object used by
       * checkout.
       */
      localStorage.setItem(
          CURRENT_USER_KEY,
          newUser.name
      );

      localStorage.setItem(
          CURRENT_USER_OBJECT_KEY,
          JSON.stringify({
              id: newUser.id,
              name: newUser.name,
              phone: newUser.phone
          })
      );

      /*
       * Keep the phone in the keys used by checkout so a newly
       * registered customer does not appear with a missing phone
       * number in the staff order dashboard.
       */
      localStorage.setItem(
          'utyccCanteenPhone',
          newUser.phone
      );

      localStorage.setItem(
          'utyccCanteenUserPhone',
          newUser.phone
      );

      form.reset();

      showNotification(
          `Account created successfully! Welcome, ${newUser.name}.`,
          'success'
      );

      setTimeout(
          function () {

              closeAuthenticationModal();

              /*
               * If the customer came from checkout, return there.
               * Otherwise reload the current page so the shared
               * navigation changes from Sign In to the customer's
               * profile immediately.
               */
              setTimeout(
                  function () {

                      if (
                          localStorage.getItem(
                              'utyccReturnToCheckout'
                          )
                      ) {

                          localStorage.removeItem(
                              'utyccReturnToCheckout'
                          );

                          window.location.href =
                              'checkout.html';

                      } else {

                          window.location.reload();

                      }

                  },
                  150
              );

          },
          900
      );

      return true;

  }



  /* ========================================================
     LOGIN
     ======================================================== */

  function loginUser(form) {

      if (!form) {

          return false;

      }


      const phoneInput =
          form.elements.phone;

      const passwordInput =
          form.elements.password;


      if (
          !phoneInput ||
          !passwordInput
      ) {

          showNotification(
              'Login form could not be loaded correctly.',
              'error'
          );

          return false;

      }


      const phone =
          normalizePhone(
              phoneInput.value
          );


      const password =
          String(
              passwordInput.value || ''
          );


      if (
          !isValidPhone(phone)
      ) {

          showNotification(
              'Please enter a valid phone number.',
              'error'
          );


          phoneInput.focus();

          return false;

      }


      if (
          !isValidPassword(password)
      ) {

          showNotification(
              'Please enter your password.',
              'error'
          );


          passwordInput.focus();

          return false;

      }


      const users =
          getRegisteredUsers();


      const user =
          users.find(
              function (account) {

                  if (
                      !account ||
                      !account.phone
                  ) {

                      return false;

                  }


                  return (
                      normalizePhone(
                          account.phone
                      ) === phone
                  );

              }
          );


      if (!user) {

          showNotification(
              'No account was found with this phone number. Please register first.',
              'error'
          );


          phoneInput.focus();

          return false;

      }


      if (
          String(user.password)
          !== password
      ) {

          showNotification(
              'Incorrect password. Please try again.',
              'error'
          );


          passwordInput.focus();

          return false;

      }


      /*
       * Store the current user's name.
       *
       * main.js uses this key for the profile display,
       * orders and customer notifications.
       */
      localStorage.setItem(
          CURRENT_USER_KEY,
          user.name
      );


      /*
       * Store useful current-user information separately.
       *
       * The password is intentionally NOT stored here.
       */
      localStorage.setItem(
          CURRENT_USER_OBJECT_KEY,
          JSON.stringify({

              id:
                  user.id,

              name:
                  user.name,

              phone:
                  user.phone

          })
      );


      form.reset();


      showNotification(
          `Welcome back, ${user.name}! Login successful.`,
          'success'
      );


      setTimeout(
          function () {

              closeAuthenticationModal();


              setTimeout(
                  function () {

                      window.location.reload();

                  },
                  150
              );

          },
          900
      );


      return true;

  }



  /* ========================================================
     LOGOUT
     ======================================================== */

  function logoutUser() {

      /*
       * IMPORTANT:
       *
       * We remove ONLY the CURRENT LOGIN SESSION.
       *
       * We DO NOT remove:
       *
       *     utyccCanteenUsers
       *
       * because that contains the registered accounts.
       */


      localStorage.removeItem(
          CURRENT_USER_KEY
      );


      localStorage.removeItem(
          CURRENT_USER_OBJECT_KEY
      );


      /*
       * Remove checkout-return flag if it exists.
       *
       * This prevents an old checkout action from
       * unexpectedly redirecting the user after logout.
       */
      localStorage.removeItem(
          'utyccReturnToCheckout'
      );


      /*
       * Show notification before redirecting.
       */
      showNotification(
          'You have been logged out successfully.',
          'success'
      );


      /*
       * Give the notification a moment to appear,
       * then return to Home.
       */
      setTimeout(
          function () {

              window.location.href =
                  'index.html';

          },
          700
      );

  }



  /* ========================================================
     INTERCEPT AUTHENTICATION FORMS
     ======================================================== */

  function initializeAuthentication() {


      /*
       * LOGIN + REGISTRATION
       *
       * Capture phase prevents the old generic submit
       * handler in main.js from running first.
       */

      document.addEventListener(
          'submit',
          function (event) {

              const form =
                  event.target;


              if (
                  !form ||
                  form.nodeName !== 'FORM'
              ) {

                  return;

              }


              /* LOGIN */

              if (
                  form.matches(
                      '[data-auth-form="login"]'
                  )
              ) {

                  event.preventDefault();

                  event.stopImmediatePropagation();

                  loginUser(form);

                  return;

              }


              /* REGISTRATION */

              if (
                  form.matches(
                      '[data-auth-form="signup"]'
                  )
              ) {

                  event.preventDefault();

                  event.stopImmediatePropagation();

                  registerUser(form);

                  return;

              }

          },
          true
      );


      /*
       * Configure phone fields after main.js creates
       * the authentication modal.
       */
      setTimeout(
          configureAuthInputs,
          300
      );


      /*
       * Reconfigure whenever the user clicks.
       */
      document.addEventListener(
          'click',
          function () {

              setTimeout(
                  configureAuthInputs,
                  50
              );

          }
      );


      /* ====================================================
         LOGOUT CLICK
         ==================================================== */

      document.addEventListener(
          'click',
          function (event) {

              const logoutButton =
                  event.target.closest(
                      '[data-logout]'
                  );


              if (!logoutButton) {

                  return;

              }


              /*
               * Stop main.js's old logout handler.
               */
              event.preventDefault();

              event.stopImmediatePropagation();


              logoutUser();

          },
          true
      );

  }



  /* ========================================================
     PUBLIC DEVELOPMENT HELPERS
     ======================================================== */

  window.UTYCCAuth = {

      getUsers:
          function () {

              return getRegisteredUsers();

          },


      isValidPhone:
          function (phone) {

              return isValidPhone(phone);

          },


      normalizePhone:
          function (phone) {

              return normalizePhone(phone);

          }

  };



  /* ========================================================
     START
     ======================================================== */

  if (
      document.readyState === 'loading'
  ) {

      document.addEventListener(
          'DOMContentLoaded',
          initializeAuthentication
      );

  } else {

      initializeAuthentication();

  }


})();