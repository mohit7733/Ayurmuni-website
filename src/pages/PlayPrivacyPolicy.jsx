import PlayLegalPolicyPage from '../components/PlayLegalPolicyPage';
import { PLAY_LEGAL as C } from '../content/playLegal';

export default function PlayPrivacyPolicy() {
  return (
    <PlayLegalPolicyPage
      policyType="privacy_policy"
      fallbackTitle={C.privacyFallbackTitle}
      fallbackSubtitle={C.privacyFallbackSubtitle}
    />
  );
}
