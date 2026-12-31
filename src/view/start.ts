// The first thing that runs. The game itself comes after it, so a player also hears about it when the physics or the script does not start.
import '@fontsource/saira-condensed/latin-500.css'; import '@fontsource/saira-condensed/latin-600.css'; import '@fontsource/saira-condensed/latin-700.css'; import '@fontsource/saira-stencil-one/latin-400.css';
import './style.css';

/** Turns the start button into a way out when something the game needs did not come. */
function trouble(): void {
  const go = document.getElementById('go') as HTMLButtonElement; go.disabled = false; go.textContent = 'Retry'; go.onclick = () => location.reload();
  document.getElementById('goal')!.textContent = typeof WebAssembly === 'object' ? 'The game files did not load. Check the connection and try again.' : 'This browser has WebAssembly switched off, and the game needs it. Try another browser, or allow this page in Lockdown Mode.';
}

addEventListener('trouble', trouble); // the game says so when its pictures do not come
import('./main').catch((e: unknown) => { console.warn(e); trouble(); });
