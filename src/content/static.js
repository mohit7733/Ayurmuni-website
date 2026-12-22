import {
  EMERGENCY_DISCLAIMER,
  REGISTERED_OFFICE,
  SUPPORT_EMAIL,
  SUPPORT_EMAIL_HREF,
  SUPPORT_HOURS,
  SUPPORT_PHONE_DISPLAY,
  SUPPORT_PHONE_TEL,
  SUPPORT_WHATSAPP_URL,
} from '../site/support';

export const STATIC_COPY = {
  splashKicker: 'Ayurveda care, made personal',
  splashBrand: 'AYURMUNI',
  splashTagline: 'Your Ayurveda',
  splashPrep: 'Preparing your wellness space',

  networkTitle: 'No internet connection',
  networkText: 'We are unable to service your network request as you are currently offline.',
  networkMark: 'Offline',
  goBack: 'Go back',

  notFoundMark: '404',
  notFoundTitle: 'Page not found',
  notFoundText: 'The page you are looking for does not exist or may have been moved.',
  goHome: 'Go to home',

  crashMark: 'Something went wrong',
  crashTitle: 'We hit an unexpected error',
  crashText: 'Please reload the page. If the problem continues, try again in a few minutes.',
  reload: 'Reload page',
  pageLoading: 'Loading…',

  policyLoading: 'Loading policy…',
  policyRetry: 'Retry',
  policyUpdated: (v) =>
    v
      ? `This policy has been updated (v${v}). Please review the latest version.`
      : 'This policy has been updated. Please review the latest version.',
  policyAccept: 'Accept',
  policyWait: 'Please wait…',
  policyEmptyContent: 'Policy content is not available.',
  openingPolicy: 'Opening policy…',

  hubLoading: 'Loading policies…',
  hubEmpty: 'No policies available.',
  hubUpdated: 'Updated — please review the latest version',
  hubRetry: 'Retry',

  faqTitle: 'FAQ',
  faqSubtitle: 'Common questions answered',
  faqSearch: 'Search FAQs',
  faqLoading: 'Loading FAQs…',
  faqEmpty: 'No FAQs found',
  faqEmptyText: 'Try another category or search term.',
  faqHelpTitle: 'Still need help?',
  faqHelpText: 'Our support team can assist with healthcare-related inquiries.',
  faqEmail: 'Email support',
  faqCall: 'Call support',
  faqWhatsApp: 'WhatsApp support',
  faqSupportMailto: SUPPORT_EMAIL_HREF,
  faqArticle: 'Help article',
  faqArticleLoading: 'Loading article…',
  faqArticleError: 'Unable to load this article',

  feedbackTitle: 'Feedback & Information',
  feedbackSubtitle: 'Find help resources and Ayurmuni’s terms, policies and licenses.',
  feedbackItems: [
    {
      title: 'Help Center',
      subtitle: 'FAQs and contact support',
      to: '/profile/faq',
      icon: 'help',
    },
    {
      title: 'Terms of Use',
      subtitle: 'Rules for using Ayurmuni',
      to: '/policies/terms-policy',
      icon: 'terms',
    },
    {
      title: 'Privacy Policy',
      subtitle: 'How we handle your data',
      to: '/policies/privacy-policy',
      icon: 'privacy',
    },
    {
      title: 'Terms, Policies and Licenses',
      subtitle: 'All legal documents',
      to: '/profile/legal-policies',
      icon: 'legal',
    },
  ],

  contactTitle: 'Contact us',
  contactSubtitle: 'We’re here to help',
  contactLead:
    'Reach Ayurmuni support for orders, appointments, account help, or general inquiries.',
  contactEmailLabel: 'Email',
  contactEmail: SUPPORT_EMAIL,
  contactEmailHref: SUPPORT_EMAIL_HREF,
  contactPhoneLabel: 'Phone / Inquiry',
  contactPhone: SUPPORT_PHONE_DISPLAY,
  contactPhoneHref: SUPPORT_PHONE_TEL,
  contactWhatsAppLabel: 'WhatsApp',
  contactWhatsApp: SUPPORT_PHONE_DISPLAY,
  contactWhatsAppHref: SUPPORT_WHATSAPP_URL,
  contactHours: SUPPORT_HOURS,
  contactHoursLabel: 'Support hours',
  contactFaq: 'Browse FAQs',
  contactOfficeLabel: 'Registered office',
  contactOffice: REGISTERED_OFFICE,
  contactNote: EMERGENCY_DISCLAIMER,
};
