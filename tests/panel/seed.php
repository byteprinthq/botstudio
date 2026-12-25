<?php
// Two test servers from our own eggs, and people with different rights. "remove" takes everything away again. Used by tests/panel.sh.
require '/app/vendor/autoload.php';
$app = require '/app/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
use Illuminate\Support\Str;
use Pterodactyl\Contracts\Eggs\ImportsEggs;
use Pterodactyl\Contracts\Servers\{CreatesServers, DeletesServers};
use Pterodactyl\Data\EggImportData;
use Pterodactyl\Models\{Allocation, Egg, EggVariable, Node, Server, Subuser, User};
use Pterodactyl\Services\Extensions\ExtensionSettings;

const PORT = 47710;
if (($argv[1] ?? '') === 'remove') {
    foreach (Server::query()->whereIn('egg_id', Egg::query()->where('name', 'like', 'botsx-test %')->pluck('id'))->get() as $server) {
        app(DeletesServers::class)->delete($server, true);
    }
    foreach (Egg::query()->where('name', 'like', 'botsx-test %')->get() as $egg) {
        EggVariable::query()->where('egg_id', $egg->id)->delete();
        $egg->delete();
    }
    User::query()->whereIn('username', ['botsxowner', 'botsxhelper', 'botsxviewer', 'botsxout'])->get()->each->delete();
    Allocation::query()->where('ip', '127.0.0.1')->whereBetween('port', [PORT, PORT + 3])->whereNull('server_id')->delete();
    foreach (['api', 'events', 'private_origins'] as $key) {
        (new ExtensionSettings('botstudio'))->set($key, '');
    }
    echo "removed\n";
    exit;
}
$person = fn (string $name, string $password, string $language): User => User::query()->forceCreate(['uuid' => (string) Str::uuid(), 'username' => $name, 'email' => "$name@example.test",
    'name_first' => 'Test', 'name_last' => 'Person', 'password' => $password, 'language' => $language, 'root_admin' => false]);
$owner = $person('botsxowner', getenv('BOTSX_PW') ?: Str::random(40), 'en');
$node = Server::query()->where('name', 'Survival')->value('node_id') ?? Node::query()->orderBy('id')->value('id');
$made = [];
foreach (['javascript' => '~ghcr.io/pterodactyl/yolks:nodejs_25', 'second' => '~ghcr.io/pterodactyl/yolks:nodejs_25'] as $kind => $image) {
    $egg = $made[$kind] = app(ImportsEggs::class)->importParsed(EggImportData::fromJson(file_get_contents('/app/extensions/botstudio/eggs/zrzur-bot-javascript.json')));
    $egg->forceFill(['name' => "botsx-test $kind bot"])->save();
    $allocation = Allocation::query()->forceCreate(['node_id' => $node, 'ip' => '127.0.0.1', 'port' => PORT + count($made), 'notes' => 'botsx-test']);
    $server = app(CreatesServers::class)->create(['name' => "Botsx $kind", 'description' => '', 'owner_id' => $owner->id, 'egg_id' => $egg->id, 'image' => $image, 'startup' => $egg->startup,
        'environment' => $egg->variables()->pluck('default_value', 'env_variable')->all(), 'memory' => 384, 'swap' => 0, 'disk' => 1000, 'io' => 500, 'cpu' => 100,
        'database_limit' => 0, 'allocation_limit' => 0, 'backup_limit' => 0, 'allocation_id' => $allocation->id]);
    for ($i = 0; $i < 90 && ! $server->fresh()->isInstalled(); $i++) {
        sleep(2);
    }
    echo $kind, ' ', $server->fresh()->isInstalled() ? 'installed' : 'NOT installed', " {$server->uuidShort}\n";
    if ($kind === 'javascript') {
        foreach (['botsxhelper' => ['ext.botstudio.view', 'ext.botstudio.setup', 'ext.botstudio.modules', 'file.read', 'file.read-content'], 'botsxviewer' => ['ext.botstudio.view'], 'botsxout' => null] as $name => $rights) {
            $user = $person($name, getenv('BOTSX_PW') ?: Str::random(40), 'ar');
            if ($rights !== null) {
                Subuser::query()->forceCreate(['user_id' => $user->id, 'server_id' => $server->id, 'permissions' => $rights]);
            }
        }
    }
}
$zrzur = getenv('BOTSX_ZRZUR');
foreach (['api' => "http://$zrzur", 'events' => "ws://$zrzur", 'private_origins' => "http://$zrzur"] as $key => $value) {
    (new ExtensionSettings('botstudio'))->set($key, $value);
}
