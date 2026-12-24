import AppDownloadLauncher from './AppDownloadLauncher';
import ChatLauncher from './chat/ChatLauncher';
import '../design/components/floating-action-dock.css';

/**
 * Bottom-right row: Get app and Ayurchat share one baseline.
 */
export default function FloatingActionDock() {
  return (
    <div className="am-float-dock" aria-label="Quick actions">
      <AppDownloadLauncher />
      <ChatLauncher />
    </div>
  );
}