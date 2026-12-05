import type { Platform } from '../../../packages/types';
import twitch from '../../../services/tts/obs_source/platforms/twitch.svg?url';
import kick from '../../../services/tts/obs_source/platforms/kick.svg?url';
import tiktok from '../../../services/tts/obs_source/platforms/tiktok.svg?url';
import { platformName } from './i18n';

const marks = { twitch, kick, tiktok };

export function PlatformMark({ platform, describe = false }: { platform: Platform; describe?: boolean }) {
  return <img className="chat-platform-mark" src={marks[platform]}
    alt={describe ? platformName[platform] : ''} data-platform={platform} width={16} height={16} />;
}
