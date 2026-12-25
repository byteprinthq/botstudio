<?php

declare(strict_types=1);

namespace BotStudio;

use Illuminate\Http\JsonResponse;
use RuntimeException;

/** A "no" with a sentence a person understands: the key is in resources/lang/<language>/settings.php under refused. */
final class Refused extends RuntimeException
{
    /** @param array<string, string|int> $values */
    public function __construct(public readonly string $key, public readonly int $status = 422, public readonly array $values = [])
    {
        parent::__construct($key);
    }

    public function render(): JsonResponse
    {
        $user = request()->user();
        $locale = $user?->language ?? 'en';
        $locale = $locale === 'zh' ? 'zh-Hans' : $locale;
        $text = (string) trans("ext-botstudio::settings.refused.{$this->key}", $this->values, $locale);

        // A "no" without a place to name ends with the sentence itself, not with ":place".
        $text = (string) preg_replace('/\s*[:：]\s*:(place|path|what)\b/u', '', $text);

        return new JsonResponse(['errors' => [['code' => $this->key, 'status' => (string) $this->status, 'detail' => $text]]], $this->status);
    }

    public function report(): bool
    {
        return true;
    }
}
