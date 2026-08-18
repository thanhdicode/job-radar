export interface XRuleFamily {
  language: 'vi' | 'en';
  category: string;
  phrases: string[];
}

export const X_RULE_FAMILIES: readonly XRuleFamily[] = [
  {
    language: 'vi',
    category: 'web',
    phrases: [
      'cần người làm website',
      'cần làm website',
      'tìm người làm web',
      'tìm dev làm web',
      'thuê dev web',
      'ai nhận làm website',
      'bên nào làm website',
    ],
  },
  {
    language: 'vi',
    category: 'landing_ecommerce',
    phrases: [
      'cần landing page',
      'làm landing page',
      'cần web bán hàng',
      'làm web bán hàng',
    ],
  },
  {
    language: 'vi',
    category: 'app',
    phrases: [
      'cần người làm app',
      'tìm dev app',
      'cần làm app',
      'thuê dev app',
    ],
  },
  {
    language: 'vi',
    category: 'automation',
    phrases: [
      'cần làm tool',
      'cần tool',
      'cần bot',
      'làm bot',
      'cần automation',
      'tự động hóa',
      'crawl data',
      'crawl dữ liệu',
    ],
  },
  {
    language: 'vi',
    category: 'fix_integration',
    phrases: [
      'cần sửa website',
      'fix website',
      'web bị lỗi',
      'tích hợp API',
    ],
  },
  {
    language: 'en',
    category: 'web',
    phrases: [
      'need a website',
      'need a web developer',
      'looking for a web developer',
      'looking for website developer',
      'looking for someone to build a website',
    ],
  },
  {
    language: 'en',
    category: 'freelance',
    phrases: [
      'need a freelancer',
      'looking for freelancer',
      'looking for a developer',
      'need a developer',
    ],
  },
  {
    language: 'en',
    category: 'app',
    phrases: [
      'need an app developer',
      'looking for app developer',
      'need someone to build an app',
    ],
  },
  {
    language: 'en',
    category: 'automation',
    phrases: [
      'need automation',
      'looking for automation developer',
      'need a bot',
      'need someone to automate',
    ],
  },
];

export function countRawXPhrases(families: readonly XRuleFamily[] = X_RULE_FAMILIES): number {
  return families.reduce((sum, family) => sum + family.phrases.length, 0);
}

