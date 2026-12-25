<?php

declare(strict_types=1);

namespace BotStudio;

/** Why a bot is off, from its last lines in the console. */
final class Health
{
    private const array KNOWN = [
        'token' => '/refused the token|InvalidSession|refused the bot/i',
        'no_token' => '/There is no token yet/i',
        'package' => '/Cannot find (?:package|module)|ERR_MODULE_NOT_FOUND|ModuleNotFoundError/i',
        'network' => '/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ETIMEDOUT|npm (?:ERR!|error) network/i',
        'memory' => '/heap out of memory|out of memory|OOMKilled/i',
        'disk' => '/ENOSPC|disk space|No space left/i',
        'node' => '/requires? Node|Unsupported engine|SyntaxError: Unexpected (?:reserved|token)/i',
        'code' => '/^\s*(?:\w*Error|Traceback)\b/i',
    ];

    /**
     * @param  list<string>  $lines
     * @return array{why: string, line: string}|null
     */
    public static function look(array $lines): ?array
    {
        // What happened last counts, not the trouble of yesterday that is still in the console.
        foreach (array_reverse($lines) as $at => $line) {
            if (preg_match('/ is online in \d+ server/', $line)) {
                return null;
            }
            foreach (self::KNOWN as $why => $sign) {
                if (preg_match($sign, $line)) {
                    return ['why' => $why, 'line' => mb_substr(Leaks::hide(trim($line)), 0, 300)];
                }
            }
            if ($at > 60) {
                break;
            }
        }

        return null;
    }
}
