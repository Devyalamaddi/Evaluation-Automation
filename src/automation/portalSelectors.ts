// Defines semantic and Tutly portal DOM selector chains for authentication, navigation, downloads, and logout.
export const PORTAL_SELECTORS = {
  login: {
    emailInput: [
      '[data-testid="email-input"]',
      'input[type="email"]',
      'input[name="email"]',
      '/html/body/astro-island[2]/div/div/div[2]/form/div[1]/input',
    ],
    passwordInput: [
      '[data-testid="password-input"]',
      'input[type="password"]',
      'input[name="password"]',
      '/html/body/astro-island[2]/div/div/div[2]/form/div[2]/div/input',
    ],
    submitButton: [
      '[data-testid="login-submit"]',
      'form button[type="submit"]',
      '/html/body/astro-island[2]/div/div/div[2]/form/button',
    ],
  },
  navigation: {
    assessmentTab: [
      '[data-testid="nav-assessment"]',
      'button:has-text("Assessment")',
      '/html/body/div[2]/div/astro-island/div/div/div[2]/div/div[2]/div/ul/li[4]/button',
    ],
    assignmentsTab: [
      '[data-testid="nav-assignments"]',
      'a:has-text("Assignments")',
      '/html/body/div[2]/div/astro-island/div/div/div[2]/div/div[2]/div/ul/li[4]/div/ul/li[1]/a',
    ],
    getByAssignmentLink: [
      '[data-testid="get-by-assignment"]',
      'a[href*="getByAssignment"]',
      '/html/body/div[2]/main/div/astro-island/div/div[1]/a',
    ],
  },
  assignments: {
    card: '[data-testid="assignment-card"]',
    evaluateButton: [
      '[data-testid="evaluate-assignment"]',
      'button:has-text("Evaluate")',
      '/html/body/div[2]/main/div/astro-island/div/div[4]/div[2]/div[1]/div[2]/button',
    ],
  },
  submissions: {
    listContainer: [
      '[data-testid="submissions-list"]',
      '/html/body/div[2]/main/div/astro-island/div/div[1]/div/div[3]',
    ],
    item: '[data-testid="submission-item"]',
    detailContainer: '[data-testid="submission-detail"]',
    downloadLink: '[data-testid="submission-download"]',
    editButton: [
      '[data-testid="edit-score"]',
      '/html/body/div[2]/main/div/astro-island/div/div[3]/div/div[1]/table/tbody/tr/td[9]/div/button[1]',
    ],
    scoreInput: [
      '[data-testid="score-input"]',
      '/html/body/div[2]/main/div/astro-island/div/div[3]/div/div[1]/table/tbody/tr/td[6]/input',
    ],
  },
  logout: {
    profileMenu: ['[data-testid="profile-menu"]', '#radix-\\:r3R1i\\:'],
    logoutButton: ['[data-testid="logout-button"]', '#radix-\\:r3R1iH1\\: > a > div'],
  },
} as const;
