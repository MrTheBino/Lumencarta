// The number of the latest published version on the download button. Without an answer from GitHub
// the button simply says "Download".
const LATEST = 'https://api.github.com/repos/MrTheBino/Lumencarta/releases/latest';

async function showVersion() {
  const answer = await fetch(LATEST, { headers: { accept: 'application/vnd.github+json' } });
  if (!answer.ok) return;
  const { tag_name: tag } = await answer.json();
  const version = /^v(\d+\.\d+\.\d+)$/.exec(tag)?.[1];
  if (version) document.querySelector('#version').textContent = ` ${version}`;
}

showVersion().catch(() => undefined);
