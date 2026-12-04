import PlayLegalPolicyPage from '../components/PlayLegalPolicyPage';
import { PLAY_LEGAL as C } from '../content/playLegal';

export default function PlayTermsConditions() {
  return (
    <PlayLegalPolicyPage
      policyType="terms_and_conditions"
      fallbackTitle={C.termsFallbackTitle}
      fallbackSubtitle={C.termsFallbackSubtitle}
      documentTitle={`${C.termsFallbackTitle} | Ayurmuni`}
    />
  );
}
