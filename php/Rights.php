<?php

declare(strict_types=1);

namespace BotStudio;

use Pterodactyl\Models\Server;
use Pterodactyl\Models\User;

/** Our own rights, and the panel's rights each of them leans on: nobody may do here what the panel forbids them elsewhere. */
final class Rights
{
    public const array ALL = ['view', 'setup', 'modules'];

    private const array NEEDS = [
        'view' => [],
        // The token is a startup value, so whoever sets it needs the right to change those.
        'setup' => ['startup.update', 'file.read-content', 'file.create', 'file.update'],
        'modules' => ['file.read-content', 'file.create', 'file.update'],
    ];

    public static function has(?User $user, Server $server, string $right): bool
    {
        if ($user === null || ! $user->can("ext.botstudio.$right", $server)) {
            return false;
        }

        return array_all(self::NEEDS[$right], fn (string $needs): bool => $user->can($needs, $server));
    }

    public static function need(?User $user, Server $server, string $right): void
    {
        if (! self::has($user, $server, $right)) {
            throw new Refused('right', 403);
        }
        if (! Allowed::open($server)) {
            throw new Refused('closed', 403);
        }
        if ($right !== 'view' && ($server->isSuspended() || ! $server->isInstalled())) {
            throw new Refused('busy_server', 409);
        }
    }

    /** @return array<string, bool> */
    public static function of(User $user, Server $server): array
    {
        $can = [];
        foreach (self::ALL as $right) {
            $can[$right] = self::has($user, $server, $right);
        }
        foreach (['start', 'restart', 'stop', 'console'] as $core) {
            $can[$core] = $user->can("control.$core", $server);
        }
        $can['files'] = $user->can('file.read', $server) && $user->can('file.read-content', $server);

        return $can;
    }
}
