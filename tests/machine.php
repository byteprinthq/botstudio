<?php

declare(strict_types=1);

namespace BotStudio;

/** For tests/units.php: a server whose files are in memory. */
final class Machine
{
    /** @param array<string, string> $files */
    public function __construct(public array $files) {}

    public function list(string $folder = ''): array
    {
        $found = [];
        foreach ($this->files as $path => $data) {
            $path = (string) $path;
            if ($folder !== '' && ! str_starts_with($path, "$folder/")) {
                continue;
            }
            $rest = $folder === '' ? $path : substr($path, strlen($folder) + 1);
            $name = explode('/', $rest)[0];
            $found[$name] = ['file' => $name === $rest, 'size' => $name === $rest ? strlen($data) : 0, 'time' => 0];
        }

        return $found;
    }

    public function at(string $path): ?array
    {
        $folder = dirname($path);

        return $this->list($folder === '.' ? '' : $folder)[basename($path)] ?? null;
    }

    public function read(string $path, int $most = 5242880): ?string
    {
        return isset($this->files[$path]) && strlen($this->files[$path]) <= $most ? $this->files[$path] : null;
    }

    /** After so many files the node goes away. */
    public ?int $cut = null;

    public function unpack(array $files): void
    {
        foreach ($files as $path => $file) {
            if ($this->cut !== null && $this->cut-- <= 0) {
                throw new \RuntimeException('cut');
            }
            $this->files[$path] = $file['data'];
        }
    }
}
