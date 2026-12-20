import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
let passed = 0;
let failed = 0;

function check(label, condition, hint = '') {
  if (condition) {
    console.log(`✅ PASS | ${label}`);
    passed++;
  } else {
    console.log(`❌ FAIL | ${label}${hint ? ` -> Gợi ý: ${hint}` : ''}`);
    failed++;
  }
}

const exists = (relPath) => fs.existsSync(path.join(root, relPath));
const readText = (relPath) =>
  exists(relPath) ? fs.readFileSync(path.join(root, relPath), 'utf8') : '';
const readJson = (relPath) => {
  try {
    return JSON.parse(readText(relPath));
  } catch {
    return null;
  }
};

console.log('\n=== 1. GỐC MONOREPO & TOOLING ===');
const rootPkg = readJson('package.json');
check(
  'File .gitignore tồn tại & chặn node_modules',
  readText('.gitignore').includes('node_modules'),
);
check(
  'File .npmrc có node-linker=hoisted',
  readText('.npmrc').includes('node-linker=hoisted'),
);
check('File pnpm-workspace.yaml tồn tại', exists('pnpm-workspace.yaml'));
check(
  'Có .prettierrc & .prettierignore',
  exists('.prettierrc') && exists('.prettierignore'),
);
check('Có eslint.config.js', exists('eslint.config.js'));
check(
  'Root package.json có scripts lint & format',
  Boolean(rootPkg?.scripts?.lint && rootPkg?.scripts?.format),
);

console.log('\n=== 2. LIB/SHARED (@caro/shared) ===');
const sharedPkg = readJson('packages/shared/package.json');
const sharedRules = readText('packages/shared/src/game-rules.ts');
check('Tên package là @caro/shared', sharedPkg?.name === '@caro/shared');
check(
  'Có đủ constants, types, game-rules, index',
  exists('packages/shared/src/constants.ts') &&
    exists('packages/shared/src/types.ts') &&
    exists('packages/shared/src/game-rules.ts') &&
    exists('packages/shared/src/index.ts'),
);
check(
  'packages/shared không import ngược từ apps/',
  !sharedRules.includes('apps/mobile'),
);

console.log('\n=== 3. MỤC 3.3 — EXPO ROUTER, DEPENDENCIES & FORM ===');
const mobilePkg = readJson('apps/frontend/package.json');
const mobileAppJson = readJson('apps/frontend/app.json');
const deps = mobilePkg?.dependencies ?? {};
const layoutSrc = readText('apps/frontend/src/app/_layout.tsx');
const loginSrc = readText('apps/frontend/src/screens/LoginScreen.tsx');

check(
  'mobile/package.json trỏ "main": "expo-router/entry"',
  mobilePkg?.main === 'expo-router/entry',
);
check(
  'mobile/app.json đã khai báo "scheme"',
  Boolean(mobileAppJson?.expo?.scheme),
);
check(
  'Đã dọn dẹp App.tsx & navigation/RootNavigator.tsx cũ',
  !exists('apps/frontend/App.tsx') &&
    !exists('apps/frontend/src/navigation/RootNavigator.tsx'),
);
check(
  'Đã cài expo-router, zustand, @tanstack/react-query',
  Boolean(
    deps['expo-router'] && deps['zustand'] && deps['@tanstack/react-query'],
  ),
);
check(
  'Đã cài reanimated, worklets, gesture-handler',
  Boolean(
    deps['react-native-reanimated'] &&
    deps['react-native-worklets'] &&
    deps['react-native-gesture-handler'],
  ),
);
check(
  'Đã cài nativewind, react-hook-form, zod',
  Boolean(deps['nativewind'] && deps['react-hook-form'] && deps['zod']),
);
check(
  'Có đủ 6 file route trong src/app/',
  exists('apps/frontend/src/app/_layout.tsx') &&
    exists('apps/frontend/src/app/index.tsx') &&
    exists('apps/frontend/src/app/login.tsx') &&
    exists('apps/frontend/src/app/game.tsx') &&
    exists('apps/frontend/src/app/history.tsx') &&
    exists('apps/frontend/src/app/leaderboard.tsx'),
);
check(
  '_layout.tsx bọc GestureHandlerRootView & QueryClientProvider',
  layoutSrc.includes('GestureHandlerRootView') &&
    layoutSrc.includes('QueryClientProvider'),
);
check(
  'Có auth.schema.ts & LoginScreen dùng useForm + zodResolver',
  exists('apps/frontend/src/schemas/auth.schema.ts') &&
    loginSrc.includes('useForm') &&
    loginSrc.includes('zodResolver'),
);

console.log(
  '\n=== 4. MỤC 3.4 — KIẾN TRÚC HOOKS - SERVICES - CORE & PURE STORES ===',
);
const gameStoreSrc = readText('apps/frontend/src/store/game.store.ts');
const gameScreenSrc = readText('apps/frontend/src/screens/GameScreen.tsx');

check(
  'Có tầng core/http (client, interceptors) & core/socket',
  exists('apps/frontend/src/core/http/client.ts') &&
    exists('apps/frontend/src/core/http/interceptors.ts') &&
    exists('apps/frontend/src/core/socket/socket.client.ts'),
);
check(
  'Có đủ 4 file services/ (auth, game, history, leaderboard)',
  exists('apps/frontend/src/services/auth.service.ts') &&
    exists('apps/frontend/src/services/game.service.ts') &&
    exists('apps/frontend/src/services/history.service.ts') &&
    exists('apps/frontend/src/services/leaderboard.service.ts'),
);
check(
  'Có đủ 3 file hooks/ (useAuth, useGame, useHistory)',
  exists('apps/frontend/src/hooks/useAuth.ts') &&
    exists('apps/frontend/src/hooks/useGame.ts') &&
    exists('apps/frontend/src/hooks/useHistory.ts'),
);
check(
  'game.store.ts thuần state (không import chéo auth/history store)',
  !gameStoreSrc.includes('useAuthStore') &&
    !gameStoreSrc.includes('useHistoryStore'),
);
check(
  'GameScreen.tsx gọi useGame() thay vì useGameStore()',
  gameScreenSrc.includes('useGame') && !gameScreenSrc.includes('useGameStore'),
);

console.log('\n=== 5. DTO & MAPPERS (CHUẨN BỊ NỐI API) ===');
check(
  'Có đủ 4 file *.dto.ts trong src/types/',
  exists('apps/frontend/src/types/auth.dto.ts') &&
    exists('apps/frontend/src/types/game.dto.ts') &&
    exists('apps/frontend/src/types/history.dto.ts') &&
    exists('apps/frontend/src/types/leaderboard.dto.ts'),
);
check(
  'Có đủ 4 file *.mapper.ts trong src/mappers/',
  exists('apps/frontend/src/mappers/auth.mapper.ts') &&
    exists('apps/frontend/src/mappers/game.mapper.ts') &&
    exists('apps/frontend/src/mappers/history.mapper.ts') &&
    exists('apps/frontend/src/mappers/leaderboard.mapper.ts'),
);

console.log('\n=== 6. BACKEND CLEAN ARCHITECTURE, API & OPS ===');
const backendMain = readText('apps/backend/src/main.ts');
const authCtrl = readText(
  'apps/backend/src/modules/auth/auth.controller.ts',
);
const aiMod = readText('apps/backend/src/modules/ai/ai.module.ts');
check(
  'Đã dọn thư mục thừa src/ & lib/ và đồng nhất tên package @caro/*',
  !exists('src') &&
    !exists('lib') &&
    mobilePkg?.name === '@caro/frontend' &&
    readJson('apps/backend/package.json')?.name === '@caro/backend',
);
check(
  'Đủ Repository cho auth, match, history, leaderboard, ai',
  exists('apps/backend/src/modules/auth/auth.repository.ts') &&
    exists('apps/backend/src/modules/match/match.repository.ts') &&
    exists('apps/backend/src/modules/history/history.repository.ts') &&
    exists('apps/backend/src/modules/leaderboard/leaderboard.repository.ts') &&
    exists('apps/backend/src/modules/ai/ai-model.repository.ts'),
);
check(
  'AuthController dùng RegisterBodyDto/LoginBodyDto + Swagger ApiTags',
  authCtrl.includes('RegisterBodyDto') &&
    authCtrl.includes('LoginBodyDto') &&
    authCtrl.includes("@ApiTags('Auth')"),
);
check(
  'AiModule đăng ký AiModelSchema & main.ts gắn GlobalExceptionFilter + Logging + WS',
  aiMod.includes('AiModelSchema') &&
    backendMain.includes('GlobalExceptionFilter') &&
    backendMain.includes('StructuredLoggingInterceptor') &&
    backendMain.includes('RealtimeGateway'),
);

console.log('\n=== 7. DOCKER, RL ENGINE & UNIT TESTS ===');
check(
  'Có Dockerfile, docker-compose.yml và service rl-trainer ONNX',
  exists('apps/backend/Dockerfile') &&
    exists('docker-compose.yml') &&
    exists('services/rl-trainer/train_onnx.py') &&
    readText('docker-compose.yml').includes('rl-trainer'),
);
check(
  'Có RL Arena, Offline Replay và checkpoint models/caro15-rl.json',
  exists('apps/backend/src/modules/ai/rl/arena.ts') &&
    exists('apps/backend/src/modules/ai/rl/offline-replay.ts') &&
    exists('apps/backend/models/caro15-rl.json'),
);
check(
  'Có unit test cho auth, match, history, leaderboard, ai và realtime',
  exists('apps/backend/src/modules/auth/auth.service.spec.ts') &&
    exists('apps/backend/src/modules/match/match.service.spec.ts') &&
    exists('apps/backend/src/modules/history/history.service.spec.ts') &&
    exists('apps/backend/src/modules/leaderboard/leaderboard.service.spec.ts') &&
    exists('apps/backend/src/modules/ai/ai.service.spec.ts') &&
    exists('apps/backend/src/modules/realtime/realtime.gateway.spec.ts'),
);

console.log('\n==============================');
console.log(`KẾT QUẢ: ${passed}/${passed + failed} đạt | ${failed} lỗi`);
if (failed > 0) process.exit(1);
