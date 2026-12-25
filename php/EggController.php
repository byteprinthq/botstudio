<?php

declare(strict_types=1);

namespace BotStudio;

use Illuminate\Contracts\Cache\LockTimeoutException;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Pterodactyl\Contracts\Eggs\ImportsEggs;
use Pterodactyl\Data\EggImportData;
use Pterodactyl\Facades\Activity;
use Pterodactyl\Models\Egg;
use Pterodactyl\Models\Server;
use Pterodactyl\Models\Tag;
use Pterodactyl\Services\Extensions\ExtensionRepository;

/** For the owner of the panel: the two eggs, and what goes with them. */
final class EggController
{
    /** What a bot of each kind has enough of; tried with these. MB, MB, percent of one core. */
    private const array LIMITS = [
        'javascript' => ['memory' => 256, 'disk' => 1024, 'cpu' => 50],
        'python' => ['memory' => 128, 'disk' => 512, 'cpu' => 50],
    ];

    /** Extensions of ours that have something for a bot server. */
    private const array NEAR = ['plans', 'shop', 'templates', 'apps', 'alerts'];

    public function show(ExtensionRepository $extensions): JsonResponse
    {
        self::may('admin:eggs.read');
        $eggs = [];
        foreach (self::LIMITS as $kind => $limits) {
            $egg = self::find($kind);
            $eggs[] = [
                'kind' => $kind, 'limits' => $limits, 'name' => $egg->name ?? self::parsed($kind)['name'], 'egg' => $egg?->id,
                'old' => $egg !== null && self::plain($egg->script_install) !== self::plain(self::parsed($kind)['scripts']['installation']['script']),
                'servers' => $egg === null ? 0 : Server::query()->where('egg_id', $egg->id)->count(),
            ];
        }
        $enabled = $extensions->enabled();

        return new JsonResponse(['eggs' => $eggs, 'bots' => Bot::query()->count(), 'near' => array_values(array_filter(self::NEAR, fn (string $id): bool => $enabled->has($id)))]);
    }

    /** The panel lets only administrators this far. Asked once more, with the right its own page for eggs wants. */
    private static function may(string $right): void
    {
        $user = request()->user();
        abort_unless($user?->root_admin === true && $user->can($right), 403);
    }

    /** Always a new egg, through the panel's own importer. One that is there already is not touched. */
    public function add(ImportsEggs $importer, ExtensionRepository $extensions, string $kind): JsonResponse
    {
        self::may('admin:eggs.create');
        $this->alone($kind, function () use ($importer, $kind): void {
            if (self::find($kind) !== null) {
                throw new Refused('egg_there', 409);
            }
            $egg = DB::transaction(function () use ($importer, $kind): Egg {
                $egg = $importer->importParsed(EggImportData::fromJson(self::file($kind)));
                $egg->tags()->syncWithoutDetaching(Tag::findOrCreateFromSlugs(['bot'])->modelKeys());

                return $egg;
            });
            Activity::event('admin:botstudio.egg')->subject($egg)->property('name', $egg->name)->log();
        });

        return $this->show($extensions);
    }

    /** A newer ready bot for servers made from now on. Only the install step: name, images, start and limits belong to the owner. */
    public function renew(ExtensionRepository $extensions, string $kind): JsonResponse
    {
        self::may('admin:eggs.update');
        $this->alone($kind, function () use ($kind): void {
            $egg = self::find($kind) ?? throw new Refused('no_egg', 404);
            $egg->forceFill(['script_install' => self::parsed($kind)['scripts']['installation']['script']])->save();
            Activity::event('admin:botstudio.egg-renewed')->subject($egg)->property('name', $egg->name)->log();
        });

        return $this->show($extensions);
    }

    /** Two presses at once must not make two eggs. */
    private function alone(string $kind, callable $do): void
    {
        try {
            Cache::lock("botstudio:egg-$kind", 30)->block(5, $do);
        } catch (LockTimeoutException) {
            throw new Refused('busy', 409);
        }
    }

    /** Ours by what it does, whoever put it in and however it is called now: our token variable, and a script that brings our bot. */
    private static function find(string $kind): ?Egg
    {
        return Egg::query()->whereHas('variables', fn ($all) => $all->where('env_variable', Bot::TOKEN))->orderBy('id')->get()
            ->first(fn (Egg $egg): bool => str_contains(implode(' ', (array) $egg->docker_images), $kind === 'python' ? 'python' : 'nodejs') && str_contains((string) $egg->script_install, "<<'BOT'"));
    }

    private static function plain(?string $script): string
    {
        return trim(str_replace("\r\n", "\n", (string) $script));
    }

    private static function file(string $kind): string
    {
        return (string) file_get_contents(dirname(__DIR__)."/eggs/zrzur-bot-$kind.json");
    }

    /** @return array<string, mixed> */
    private static function parsed(string $kind): array
    {
        return json_decode(self::file($kind), true, 32, JSON_THROW_ON_ERROR);
    }
}
