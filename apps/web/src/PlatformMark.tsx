import type { Platform } from '../../../packages/types';
import twitch from '../../../services/tts/obs_source/platforms/twitch.svg?url';
import kick from '../../../services/tts/obs_source/platforms/kick.svg?url';

export function PlatformMark({ platform, describe = false }: { platform: Platform; describe?: boolean }) {
  if (platform !== 'twitch' && platform !== 'kick') return null;
  return <img className="chat-platform-mark" src={platform === 'twitch' ? twitch : kick}
    alt={describe ? (platform === 'twitch' ? 'Twitch' : 'Kick') : ''} data-platform={platform} width={16} height={16} />;
}
