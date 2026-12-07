'use strict';

function setupDownloads() {
  const status = document.getElementById('download-status');
  const save = document.getElementById('save-offline');
  const install = document.getElementById('install-app');
  const help = document.getElementById('install-help');
  const runningAsApp = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  let installPrompt;

  document.querySelector('.download-options a').addEventListener('click', event => {
    if (navigator.onLine) return;
    event.preventDefault();
    status.textContent = 'Reconnect to download the ebook file. Pages saved on this device are still available in the app.';
  });

  if (!runningAsApp) {
    help.hidden = false;
    help.onclick = () => {
      status.textContent = 'In Safari on iPhone or iPad, use Share → Add to Home Screen. On other devices, look for Install app or Add to Home screen in your browser menu.';
    };
    window.addEventListener('beforeinstallprompt', event => {
      event.preventDefault();
      installPrompt = event;
      install.hidden = false;
      help.hidden = true;
    });
    window.addEventListener('appinstalled', () => {
      install.hidden = true;
      help.hidden = true;
      status.textContent = 'App installed. Save it for offline use to read every page without a connection.';
    });
    install.onclick = async () => {
      if (!installPrompt) return;
      try {
        const { outcome } = await installPrompt.prompt();
        if (outcome === 'accepted') status.textContent = 'Use Save app for offline use to keep every page on this device.';
      } catch {
        status.textContent = 'Use your browser menu to install the app.';
      } finally {
        installPrompt = null;
        install.hidden = true;
        help.hidden = window.matchMedia('(display-mode: standalone)').matches;
      }
    };
  }

  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
    .then(() => navigator.serviceWorker.ready)
    .then(registration => {
      save.hidden = false;
      save.onclick = () => {
        if (!registration.active) {
          status.textContent = 'The offline app is still starting. Try again in a moment.';
          return;
        }
        save.disabled = true;
        status.textContent = 'Saving the book on this device…';
        const channel = new MessageChannel();
        const timer = setTimeout(() => {
          finish('Offline saving took too long. Try again, or download the ebook file.');
        }, 180000);
        function finish(message) {
          clearTimeout(timer);
          channel.port1.close();
          save.disabled = false;
          status.textContent = message;
        }
        channel.port1.onmessage = ({ data }) => {
          if (data.type === 'progress') {
            status.textContent = `Saved ${data.done} of ${data.total} pages…`;
          } else if (data.type === 'complete') {
            finish('All pages are saved for offline reading on this device.');
          } else {
            finish('Could not save every page. Check your connection or download the ebook file.');
          }
        };
        registration.active.postMessage({ type: 'SAVE_BOOK' }, [channel.port2]);
      };
    })
    .catch(() => {
      status.textContent = 'Offline app storage is unavailable here. You can download the ebook file.';
    });
}
