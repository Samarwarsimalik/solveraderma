
import { createHash } from 'node:crypto';

const error = (message, status = 502) =>
    Object.assign(new Error(message), { status });

export function cloudConfig(env = process.env) {
    const cloud = env.CLOUDINARY_CLOUD_NAME?.trim();
    const key = env.CLOUDINARY_API_KEY?.trim();
    const secret = env.CLOUDINARY_API_SECRET?.trim();

    if (
        !cloud ||
        !/^[a-zA-Z0-9_-]+$/.test(cloud) ||
        !key ||
        !secret
    ) {
        throw error(
            'Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET.',
            503
        );
    }

    return { cloud, key, secret };
}

const endpoint = (config, resource, action) =>
    `https://api.cloudinary.com/v1_1/${config.cloud}/${resource}/${action}`;

const mimeExtension = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'video/mp4': 'mp4',
    'video/webm': 'webm'
};

const validId = id =>
    /^solveraderma\/(?:media|reviews)\/[a-f0-9]{24}(?:-[a-f0-9]{16})?$/.test(id);

// Cloudinary delivery URL
export function deliveryUrl(meta, config = cloudConfig()) {

    if (
        !meta ||
        meta.cloud !== config.cloud ||
        !validId(meta.publicId) ||
        !['image', 'video'].includes(meta.resourceType) ||
        !['upload', 'authenticated'].includes(meta.deliveryType) ||
        !/^\w+$/.test(meta.format) ||
        !/^\d+$/.test(String(meta.version))
    ) {
        throw error('Invalid Cloudinary media metadata.');
    }

    return `https://res.cloudinary.com/${config.cloud}/${meta.resourceType}/${meta.deliveryType}/v${meta.version}/${meta.publicId}.${meta.format}`;
}

// Generate signed download URL
export function privateDownloadUrl(
    meta,
    config = cloudConfig(),
    now = Math.floor(Date.now() / 1000)
) {

    deliveryUrl(meta, config);

    const params = {
        expires_at: String(now + 120),
        format: meta.format,
        public_id: meta.publicId,
        timestamp: String(now),
        type: meta.deliveryType
    };

    const sign = Object.entries(params)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, value]) => `${key}=${value}`)
        .join('&');

    const signature = createHash('sha256')
        .update(sign + config.secret)
        .digest('hex');

    return (
        endpoint(config, meta.resourceType, 'download') +
        '?' +
        new URLSearchParams({
            ...params,
            api_key: config.key,
            signature
        })
    );
}

// Upload image or video to Cloudinary
export async function uploadCloud(
    data,
    mime,
    publicId,
    {
        privateAsset = false,
        fetcher = fetch,
        config = cloudConfig()
    } = {}
) {

    if (
        !Buffer.isBuffer(data) ||
        !data.length ||
        !mimeExtension[mime] ||
        !validId(publicId)
    ) {
        throw error('Invalid media upload.', 400);
    }

    const resourceType = mime.startsWith('video/')
        ? 'video'
        : 'image';

    const deliveryType = privateAsset
        ? 'authenticated'
        : 'upload';

    const form = new FormData();

    form.set(
        'file',
        new Blob([data], { type: mime }),
        'media.' + mimeExtension[mime]
    );

    form.set('public_id', publicId);
    form.set('type', deliveryType);
    form.set('overwrite', 'false');

    let response;
    let result;

    try {

        response = await fetcher(
            endpoint(config, resourceType, 'upload'),
            {
                method: 'POST',

                headers: {
                    Authorization:
                        'Basic ' +
                        Buffer.from(
                            config.key + ':' + config.secret
                        ).toString('base64')
                },

                body: form,

                signal: AbortSignal.timeout(90000),

                redirect: 'error'
            }
        );

        if (!response.ok) {

            const details = await response
                .json()
                .catch(() => ({}));

            const message = String(
                details.error?.message || 'Unknown error'
            ).replaceAll(config.secret, '[REDACTED]');

            console.error(
                'Cloudinary upload error:',
                response.status,
                message
            );

            throw Error('Upload failed');
        }

        result = await response.json();

    } catch {

        throw error(
            'Cloudinary upload failed. No image data was removed.'
        );
    }

    const meta = {
        cloud: config.cloud,
        publicId: result.public_id,
        resourceType: result.resource_type,
        deliveryType: result.type,
        format: result.format,
        version: result.version,
        assetId: result.asset_id
    };

    if (
        meta.publicId !== publicId ||
        meta.resourceType !== resourceType ||
        meta.deliveryType !== deliveryType ||
        !meta.assetId
    ) {
        throw error('Unexpected Cloudinary upload response.');
    }

    meta.url = deliveryUrl(meta, config);

    return meta;
}

// Download original or CDN-delivered media
export async function cloudBytes(
    meta,
    {
        fetcher = fetch,
        config = cloudConfig(),
        original = false
    } = {}
) {

    const url =
        original || meta.deliveryType === 'authenticated'
            ? privateDownloadUrl(meta, config)
            : deliveryUrl(meta, config);

    try {

        const response = await fetcher(url, {
            signal: AbortSignal.timeout(45000),
            redirect: 'error'
        });

        if (!response.ok) {

            console.error(
                'Cloudinary download error:',
                response.status
            );

            throw Error('Download failed');
        }

        const bytes = Buffer.from(
            await response.arrayBuffer()
        );

        if (!bytes.length) {
            throw Error('Empty Cloudinary file');
        }

        return bytes;

    } catch {

        throw error(
            'Cloudinary media could not be retrieved.'
        );
    }
}

// Delete Cloudinary asset
export async function destroyCloud(
    meta,
    {
        fetcher = fetch,
        config = cloudConfig()
    } = {}
) {

    deliveryUrl(meta, config);

    const body = new URLSearchParams({
        public_id: meta.publicId,
        type: meta.deliveryType,
        invalidate: 'true'
    });

    const response = await fetcher(
        endpoint(config, meta.resourceType, 'destroy'),
        {
            method: 'POST',

            headers: {
                Authorization:
                    'Basic ' +
                    Buffer.from(
                        config.key + ':' + config.secret
                    ).toString('base64')
            },

            body,

            signal: AbortSignal.timeout(30000),

            redirect: 'error'
        }
    );

    if (
        !response.ok ||
        !['ok', 'not found'].includes(
            (await response.json()).result
        )
    ) {
        throw error('Cloudinary cleanup failed.');
    }
}
