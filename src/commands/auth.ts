import { Command } from 'commander';
import chalk from 'chalk';
import { input, confirm, password } from '@inquirer/prompts';
import { setApiKey, getApiKey, clearApiKey, setApiBase, getApiBase, DEFAULT_API_BASE } from '../lib/config.js';

export const authCommand = new Command('auth')
  .description('Configure Atlas API authentication')
  .option('-k, --key <key>', 'Set API key directly')
  .option('--api-base <url>', 'Set custom API base URL (for local dev, use your Shopify app URL)')
  .option('--local', 'Configure for local development (will prompt for tunnel URL)')
  .option('--clear', 'Clear stored credentials')
  .option('--show', 'Show current configuration')
  .action(async (options) => {
    // Show current config
    if (options.show) {
      const key = await getApiKey();
      const base = getApiBase();
      const isLocal = base.includes('localhost') || base.includes('.trycloudflare.com') || base.includes('ngrok');
      console.log(chalk.bold('\nCurrent Configuration:'));
      console.log(`  API Base: ${chalk.cyan(base)} ${isLocal ? chalk.yellow('(local dev)') : ''}`);
      console.log(`  API Key:  ${key ? chalk.green(key.slice(0, 12) + '...') : chalk.yellow('Not set')}`);
      console.log('');
      if (isLocal) {
        console.log(chalk.dim('  Note: Using local dev URL. For production, run:'));
        console.log(chalk.dim(`    atlas auth --api-base ${DEFAULT_API_BASE}`));
      }
      return;
    }

    // Local development setup
    if (options.local) {
      console.log(chalk.bold('\n🔧 Local Development Setup\n'));
      console.log(chalk.dim('When running `shopify app dev`, your app gets a tunnel URL like:'));
      console.log(chalk.dim('  https://admin.shopify.com/store/YOUR-STORE/apps/YOUR-APP'));
      console.log(chalk.dim('  or a cloudflare/ngrok tunnel URL\n'));
      
      const tunnelUrl = await input({
        message: 'Enter your Shopify app URL or tunnel URL:',
        validate: (value) => {
          if (!value.startsWith('http')) {
            return 'URL should start with http:// or https://';
          }
          return true;
        },
      });
      
      // Clean up the URL and append /api/auth
      let apiBase = tunnelUrl.replace(/\/$/, '');
      if (!apiBase.endsWith('/api/auth')) {
        apiBase = `${apiBase}/api/auth`;
      }
      
      try {
        setApiBase(apiBase, { allowInsecureLocalhost: true });
        console.log(chalk.green(`\n✓ API base set to: ${apiBase}`));
        console.log(chalk.dim('  Now set your API key with: atlas auth --key YOUR_KEY\n'));
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Invalid API base URL';
        console.error(chalk.red(`\nError: ${message}`));
        process.exit(1);
      }
      return;
    }

    // Clear credentials
    if (options.clear) {
      const confirmed = await confirm({
        message: 'Clear stored API credentials?',
        default: false,
      });
      if (confirmed) {
        try {
          await clearApiKey();
          console.log(chalk.green('✓ Credentials cleared'));
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Failed to clear credentials';
          console.error(chalk.red(`\nError: ${message}`));
          process.exit(1);
        }
      }
      return;
    }

    // Set API base if provided
    if (options.apiBase) {
      try {
        setApiBase(options.apiBase, { allowInsecureLocalhost: true });
        console.log(chalk.green(`✓ API base set to: ${options.apiBase}`));
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Invalid API base URL';
        console.error(chalk.red(`\nError: ${message}`));
        process.exit(1);
      }
    }

    // Set API key
    let key = options.key;
    if (!key) {
      console.log(chalk.bold('\nAtlas API Authentication'));
      console.log(chalk.dim('Get your API key from the Atlas app settings.\n'));
      
      key = await password({
        message: 'Enter your Atlas API key:',
        validate: (value) => {
          if (!value.startsWith('atlas_')) {
            return 'API key should start with "atlas_"';
          }
          if (value.length < 20) {
            return 'API key seems too short';
          }
          return true;
        },
      });
    }

    if (key) {
      try {
        await setApiKey(key);
        console.log(chalk.green('\n✓ API key saved securely'));
        console.log(chalk.dim('  You can now use atlas commands to generate stores.\n'));
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to save API key';
        console.error(chalk.red(`\nError: ${message}`));
        console.log(chalk.dim('  Tip: Set ATLAS_API_KEY in your environment instead.\n'));
        process.exit(1);
      }
    }
  });
