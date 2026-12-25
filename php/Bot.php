<?php

declare(strict_types=1);

namespace BotStudio;

use Illuminate\Database\Eloquent\Model;
use Pterodactyl\Models\EggVariable;
use Pterodactyl\Models\Server;
use Pterodactyl\Models\ServerVariable;

/** Which bot a server runs: its name and picture, as Zrzur said them. The token is not here; it stands in the startup values of the server and nowhere else. */
final class Bot extends Model
{
    public const string TOKEN = 'ZRZUR_BOT_TOKEN';

    protected $table = 'botsx_bots';

    protected $primaryKey = 'server_id';

    public $incrementing = false;

    protected $guarded = [];

    /** Servers whose egg asks for the token of a Zrzur bot. */
    public static function fits(Server $server): bool
    {
        return Allowed::open($server) && self::variable($server, self::TOKEN) !== null;
    }

    public static function variable(Server $server, string $name): ?EggVariable
    {
        return $server->variables()->where('env_variable', $name)->first();
    }

    public static function token(Server $server): string
    {
        $variable = self::variable($server, self::TOKEN);

        return trim((string) ($variable?->getAttribute('server_value') ?? $variable?->default_value));
    }

    /**
     * Written past the panel's own action on purpose: that one writes the old and the new value into the activity log, and a token must never stand there.
     *
     * @param  array<string, string>  $values
     */
    public static function set(Server $server, array $values): void
    {
        foreach ($values as $name => $value) {
            if (($variable = self::variable($server, $name)) !== null) {
                ServerVariable::query()->updateOrCreate(['server_id' => $server->id, 'variable_id' => $variable->id], ['variable_value' => $value]);
            }
        }
    }
}
